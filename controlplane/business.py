"""Businesses in Assimilis: shared records, positions, people, a directory of who
has what, and export/import. Served by the accounts service at /v1/business/.

Who is in which business comes only from the account store:
  - the creator (Prime) works in the business "prime";
  - a client who owns a business (businesses table) is its owner;
  - staff belong to the business in their tenant_id, if that business is active.
Everyone else is refused. Owners can do everything in their business. Staff get
what their position allows, per collection: none, read, add or edit. A member
with no position sees nothing (fail closed).

Roles (DAOP phase 1): a position the owner makes with a tier (admin, manager, staff or guest) also carries a role
policy from role_policy.py: models, budget, scopes, objects, templates, approval level and canvas type. The
shared-model ledger enforces the models and budget on the server. Admin-tier members can also read the people list
and the business's audit log; only the owner changes anything.

The audit log (DAOP phase 1, slice 2) records every change people make here, including each record change, and the
agent actions their Worlds report (`agent.*` events, stored under the signed-in person, capped per day).

Records use the same engine as Assimilis World (webui/api/world_records.py), in a
folder per business. The directory lets a business list the stock lists it wants
others to see (item, price, in stock yes or no; never quantities, costs or
customers), so when one business does not have something, Assimilis can suggest
another that does.

Plugin objects (DAOP phase 5): the owner says which tiers may use each plugin in the catalog
(webui/static/assimilis-plugins.json; admins only until the owner changes it). GET business/plugins gives a member
only the plugins they may use; owners and admins also see who may use each. Strix is the owner's alone. The plugins'
health checks run on the World's own server, because this service has no network of its own. GET
business/plugins/<id>/access is the plugin gate's question (nginx auth_request): 200 if this person may use the
plugin, 403 if not, so a plugin's own GUI is reached only through Assimilis's sign-in.
"""
import importlib.util
import json
import re
import threading
import time
from pathlib import Path

import role_policy

LEVELS = ("none", "read", "add", "edit")
NEEDS = {"list": "none", "get": "read", "add": "add", "adjust": "add", "sell": "add",
         "update": "edit", "delete": "edit", "create": "edit"}
POSITION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _&/-]{0,39}$")
ACCESS_KEY_RE = re.compile(r"^(\*|kind:[a-z_]{1,40}|[A-Za-z0-9_-]{1,80})$")
BUSINESS_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$")
AGENT_EVENT_RE = re.compile(r"^agent\.[a-z][a-z_.]{0,39}$")
AGENT_EVENTS_PER_DAY = 500
PLUGIN_CATALOG = Path(__file__).resolve().parents[1] / "server" / "static" / "assimilis-plugins.json"
PLUGIN_ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,39}$")
PLUGIN_DEFAULT_ALLOW = ("admin",)
WRITES = ("add", "adjust", "sell", "update", "delete", "create")
LISTABLE_KINDS = ("inventory", "kitchen", "parts_catalog")
_LOCK = threading.Lock()


def _engine():
    """The records engine shared with Assimilis World (deployed beside this service)."""
    path = Path(__file__).resolve().parents[1] / "server" / "api" / "world_records.py"
    spec = importlib.util.spec_from_file_location("assimilis_world_records", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class BusinessService:
    def __init__(self, store, root):
        self.store = store
        self.root = Path(root)
        self.records = _engine()

    # ---- who is this, in which business ---------------------------------
    def membership(self, actor):
        uid = actor.get("id") if isinstance(actor, dict) else None
        with self.store.db() as db:
            user = db.execute("SELECT id,username,role,tenant_id,enabled FROM users WHERE id=?", (uid,)).fetchone()
            if not user or user["enabled"] != 1:
                raise PermissionError("Business unavailable")
            if user["role"] == "developer" and user["id"] == self.store.creator_id:
                return {"business": "prime", "owner": True, "user": dict(user)}
            tid = user["tenant_id"]
            if user["role"] == "client" and tid:
                if db.execute("SELECT 1 FROM businesses WHERE id=? AND owner_user_id=?", (tid, uid)).fetchone():
                    return {"business": tid, "owner": True, "user": dict(user)}
            if user["role"] == "staff" and tid:
                owner = db.execute("SELECT u.id FROM businesses b JOIN users u ON u.id=b.owner_user_id "
                                   "WHERE b.id=? AND u.tenant_id=b.id AND u.role='client' AND u.enabled=1", (tid,)).fetchone()
                if owner:
                    return {"business": tid, "owner": False, "user": dict(user)}
        raise PermissionError("Business unavailable")

    def _dir(self, business):
        if not BUSINESS_RE.match(business):
            raise PermissionError("Business unavailable")
        d = self.root / business
        (d / "records").mkdir(parents=True, exist_ok=True)
        return d

    def _read(self, business, name, default):
        p = self._dir(business) / name
        try:
            return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default
        except (OSError, ValueError):
            return default

    def _write(self, business, name, data):
        p = self._dir(business) / name
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        tmp.replace(p)

    def _audit(self, actor_id, event, target):
        with self.store.db() as db:
            db.execute("INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)", (time.time(), actor_id, event, str(target)[:120]))

    # ---- positions and access ----------------------------------------------
    def _team(self, business):
        return self._read(business, "team.json", {"positions": {}, "members": {}, "pending": {}})

    def _settle(self, business):
        """Invites the owner gave a position to, now accepted: that person gets the position."""
        team = self._team(business)
        if not team["pending"]:
            return team
        with self.store.db() as db:
            rows = db.execute("SELECT id,redeemed_by FROM invites WHERE tenant_id=? AND redeemed_by IS NOT NULL", (business,)).fetchall()
        done = [(r["id"], r["redeemed_by"]) for r in rows if r["id"] in team["pending"]]
        if done:
            with _LOCK:
                team = self._team(business)
                for iid, uid in done:
                    if iid in team["pending"]:
                        team["members"].setdefault(uid, team["pending"].pop(iid))
                self._write(business, "team.json", team)
        return team

    def _position_of(self, m):
        if m["owner"]:
            return None
        team = self._settle(m["business"])
        name = team["members"].get(m["user"]["id"])
        return team["positions"].get(name) if name else None

    def level(self, m, collection, kind=""):
        if m["owner"]:
            return "edit"
        pos = self._position_of(m)
        if not pos:
            return "none"
        access = pos.get("access", {})
        return access.get(collection) or (access.get("kind:" + kind) if kind else None) or access.get("*") or "none"

    def _kind(self, business, collection):
        try:
            with self.records.at_root(self._dir(business) / "records"):
                data = self.records._load(collection)
            return (data or {}).get("kind", "")
        except ValueError:
            return ""

    def _allowed(self, m, collection, need):
        lvl = self.level(m, collection, self._kind(m["business"], collection))
        return LEVELS.index(lvl) >= LEVELS.index(need)

    # ---- records -------------------------------------------------------------
    def records_op(self, m, body):
        op = body.get("op")
        if op not in NEEDS:
            return 400, {"error": "Unknown operation"}
        col = body.get("collection")
        if op == "create" and not m["owner"] and self.level(m, "*") != "edit":
            raise PermissionError("Only the owner or a position with full access can make new records")
        if op not in ("list", "create") and not self._allowed(m, col, NEEDS[op]):
            raise PermissionError("Your position does not allow this")
        if op == "sell" and body.get("sales") and not self._allowed(m, body["sales"], "add"):
            raise PermissionError("Your position cannot record sales")
        body = dict(body, by=m["user"]["username"])
        with self.records.at_root(self._dir(m["business"]) / "records"):
            payload, status = self.records.handle(body)
        if op in WRITES and status < 300:
            self._audit(m["user"]["id"], "business.records." + op, col)
        if op == "list" and status == 200:
            payload["collections"] = [c for c in payload["collections"]
                                      if self.level(m, c["collection"], c.get("kind") or "") != "none"]
        return status, payload

    # ---- people (owners only) --------------------------------------------------
    def _owner(self, m):
        if not m["owner"]:
            raise PermissionError("Only the business owner can do this")

    def role_of(self, m):
        """The member's role policy, or None for the owner and for positions without a tier."""
        if m["owner"]:
            return None
        role = (self._position_of(m) or {}).get("role")
        if not role:
            return None
        try:
            return role_policy.normalize(role.get("tier"), {k: v for k, v in role.items() if k != "tier"})
        except (ValueError, AttributeError):
            return dict(role_policy.CLOSED)

    def _owner_or_admin(self, m):
        if not m["owner"] and (self.role_of(m) or {}).get("tier") != "admin":
            raise PermissionError("Only the business owner or an admin can see this")

    def audit(self, m, limit=200):
        """The newest audit entries made by the people of this business (owner and admin tier only)."""
        self._owner_or_admin(m)
        limit = max(1, min(int(limit or 200), 500))
        with self.store.db() as db:
            if m["business"] == "prime":
                creator = getattr(self.store, "creator_id", None)
                ids = [creator] if creator else []
            else:
                ids = [r["id"] for r in db.execute("SELECT id FROM users WHERE tenant_id=?", (m["business"],))]
            if not ids:
                return {"business": m["business"], "entries": []}
            marks = ",".join("?" * len(ids))
            rows = db.execute("SELECT a.at,a.actor,a.event,a.target,u.username FROM audit a LEFT JOIN users u ON u.id=a.actor "
                              f"WHERE a.actor IN ({marks}) ORDER BY a.id DESC LIMIT ?", (*ids, limit)).fetchall()
        return {"business": m["business"], "entries": [
            {"at": r["at"], "actor": r["actor"], "username": r["username"] or "", "event": r["event"], "target": r["target"]}
            for r in rows]}

    def log_agent(self, m, body):
        """An agent action a member's World reports. Who and when come from the session; only the event is theirs."""
        event = body.get("event") if isinstance(body, dict) else None
        target = body.get("target", "") if isinstance(body, dict) else ""
        if not isinstance(event, str) or not AGENT_EVENT_RE.match(event) or not isinstance(target, str):
            raise ValueError("An agent event is agent.<what>, with a short text target")
        uid = m["user"]["id"]
        with self.store.db() as db:
            today = db.execute("SELECT COUNT(*) FROM audit WHERE actor=? AND event LIKE 'agent.%' AND at>=?",
                               (uid, time.time() - 86400)).fetchone()[0]
        if today >= AGENT_EVENTS_PER_DAY:
            return {"logged": False, "reason": "daily limit"}
        self._audit(uid, event, target)
        return {"logged": True}

    # ---- plugin objects: who may use each (DAOP phase 5) -------------------------
    def _plugins(self):
        try:                                  # the gate asks on every request a plugin page makes: read the file once
            key = (str(PLUGIN_CATALOG), PLUGIN_CATALOG.stat().st_mtime_ns)
            cached = getattr(self, "_plugin_cache", None)
            if not cached or cached[0] != key:
                cached = (key, {p["id"]: p for p in json.loads(PLUGIN_CATALOG.read_text(encoding="utf-8"))["plugins"]})
                self._plugin_cache = cached
            return dict(cached[1])
        except (OSError, ValueError, KeyError, TypeError):
            return {}                         # no catalog here: nobody gets a plugin, never everyone

    def _plugin_allow(self, business, catalog):
        saved = self._read(business, "plugins.json", {})
        saved = saved if isinstance(saved, dict) else {}
        out = {}
        for pid, p in catalog.items():
            if p.get("owner_only"):
                out[pid] = []
                continue
            allow = (saved.get(pid) or {}).get("allow") if isinstance(saved.get(pid), dict) else None
            out[pid] = [t for t in allow if t in role_policy.TIERS] if isinstance(allow, list) else list(PLUGIN_DEFAULT_ALLOW)
        return out

    def plugins(self, m):
        """The plugins this person may use ("mine"); owners and admins also get who may use each ("allow")."""
        catalog = self._plugins()
        allow = self._plugin_allow(m["business"], catalog)
        if m["owner"]:
            mine = list(catalog)
        else:
            role = self.role_of(m)
            if role:
                tier = "" if role.get("closed") else role.get("tier", "")
            else:                             # a position made before tiers counts as staff; no position, nothing
                tier = "staff" if self._position_of(m) else ""
            mine = [pid for pid in catalog if tier and tier in allow[pid]]
        out = {"business": m["business"], "mine": mine}
        if m["owner"] or (self.role_of(m) or {}).get("tier") == "admin":
            out["allow"] = allow
        return out

    def plugin_access(self, m, pid):
        """The plugin gate's question: may this person use this plugin? Unknown plugins are never allowed."""
        return isinstance(pid, str) and bool(PLUGIN_ID_RE.match(pid)) and pid in self.plugins(m)["mine"]

    def set_plugin_allow(self, m, pid, body):
        """The owner says which tiers may use a plugin (an empty list: only the owner)."""
        self._owner(m)
        catalog = self._plugins()
        if not isinstance(pid, str) or not PLUGIN_ID_RE.match(pid) or pid not in catalog:
            raise ValueError("Unknown plugin")
        tiers = body.get("allow") if isinstance(body, dict) else None
        if not isinstance(tiers, list) or not all(isinstance(t, str) and t in role_policy.TIERS for t in tiers):
            raise ValueError("allow is a list of tiers: " + ", ".join(role_policy.TIERS))
        tiers = [t for t in role_policy.TIERS if t in tiers]
        if catalog[pid].get("owner_only") and tiers:
            raise ValueError(f"{catalog[pid].get('software', pid)} is for the owner only, against the owner's own systems")
        with _LOCK:
            saved = self._read(m["business"], "plugins.json", {})
            saved = saved if isinstance(saved, dict) else {}
            saved[pid] = {"allow": tiers}
            self._write(m["business"], "plugins.json", saved)
        self._audit(m["user"]["id"], "plugin.allow", f"{pid}: {', '.join(tiers) or 'owner only'}")
        return {"id": pid, "allow": tiers}

    def people(self, m, actor):
        self._owner_or_admin(m)
        team = self._settle(m["business"])
        with self.store.db() as db:
            rows = db.execute("SELECT id,username,display_name,role,enabled FROM users WHERE tenant_id=? ORDER BY username",
                              (m["business"],)).fetchall() if m["business"] != "prime" else []
        def tier(r):
            if r["role"] == "client":
                return "owner"
            return ((team["positions"].get(team["members"].get(r["id"], "")) or {}).get("role") or {}).get("tier", "")
        people = [{"id": r["id"], "username": r["username"], "name": r["display_name"] or r["username"], "role": r["role"],
                   "enabled": r["enabled"] == 1, "position": "Owner" if r["role"] == "client" else team["members"].get(r["id"], ""),
                   "tier": tier(r)}
                  for r in rows]
        try:
            invites = [i for i in self.store.list_invites(actor) if i.get("tenant_id") == m["business"]]
        except PermissionError:
            invites = []
        for i in invites:
            i["position"] = team["pending"].get(i["id"], "")
        return {"business": m["business"], "people": people, "positions": team["positions"], "invites": invites}

    def set_position(self, m, name, data):
        self._owner(m)
        if not isinstance(name, str) or not POSITION_RE.match(name) or name.lower() == "owner":
            raise ValueError("Use a position name of up to 40 letters, numbers and spaces")
        access = data.get("access") if isinstance(data, dict) else None
        if not isinstance(access, dict) or len(access) > 100:
            raise ValueError("A position needs an access list")
        clean = {}
        for k, v in access.items():
            if not isinstance(k, str) or not ACCESS_KEY_RE.match(k) or v not in LEVELS:
                raise ValueError("Each access entry is a collection, kind:<kind> or *, with none, read, add or edit")
            clean[k] = v
        entry = {"access": clean, "brain": str(data.get("brain") or "")[:60]}
        if data.get("tier") not in (None, ""):
            entry["role"] = role_policy.normalize(data.get("tier"), data.get("role"))
        elif data.get("role") is not None:
            raise ValueError("A role needs a tier: admin, manager, staff or guest")
        with _LOCK:
            team = self._team(m["business"])
            old = team["positions"].get(name) or {}
            # A page that predates roles sends only the access list: keep the role and brain it doesn't know about.
            # The role editor sends "tier" ("" removes the role).
            if "tier" not in data and "role" not in data and old.get("role"):
                entry["role"] = old["role"]
            if "brain" not in data and old.get("brain"):
                entry["brain"] = old["brain"]
            team["positions"][name] = entry
            self._write(m["business"], "team.json", team)
        self._audit(m["user"]["id"], "business.position.set", name + (" (" + entry["role"]["tier"] + ")" if "role" in entry else ""))
        return team["positions"][name]

    def delete_position(self, m, name):
        self._owner(m)
        with _LOCK:
            team = self._team(m["business"])
            if name not in team["positions"]:
                raise LookupError("No such position")
            del team["positions"][name]
            team["members"] = {u: p for u, p in team["members"].items() if p != name}
            self._write(m["business"], "team.json", team)
        self._audit(m["user"]["id"], "business.position.delete", name)
        return {"deleted": name}

    def assign(self, m, uid, position):
        self._owner(m)
        with self.store.db() as db:
            row = db.execute("SELECT id FROM users WHERE id=? AND role='staff' AND tenant_id=?", (uid, m["business"])).fetchone()
        if not row:
            raise PermissionError("That person is not staff of this business")
        with _LOCK:
            team = self._team(m["business"])
            if position in (None, "", "none"):
                team["members"].pop(uid, None)          # no position: no access
            elif position not in team["positions"]:
                raise ValueError("No such position")
            else:
                team["members"][uid] = position
            self._write(m["business"], "team.json", team)
        self._audit(m["user"]["id"], "business.member.position", uid)
        return {"id": uid, "position": team["members"].get(uid, "")}

    def invite(self, m, actor, position, ttl):
        self._owner(m)
        team = self._team(m["business"])
        if position and position not in team["positions"]:
            raise ValueError("No such position")
        inv = self.store.issue_invite(actor, "staff", m["business"], ttl if isinstance(ttl, int) else 86400)
        if position:
            with _LOCK:
                team = self._team(m["business"])
                team["pending"][inv["id"]] = position
                self._write(m["business"], "team.json", team)
        return dict(inv, position=position or "")

    # ---- directory: who has what ----------------------------------------------
    def set_directory(self, m, data):
        self._owner(m)
        if not isinstance(data, dict):
            raise ValueError("Invalid directory settings")
        cols = data.get("collections") or []
        if not isinstance(cols, list) or len(cols) > 20:
            raise ValueError("List up to 20 collections")
        for c in cols:
            if self._kind(m["business"], c) not in LISTABLE_KINDS:
                raise ValueError("Only stock lists (inventory, kitchen, parts) can be listed")
        entry = {"listed": bool(data.get("listed")), "name": str(data.get("name") or m["business"]).strip()[:80],
                 "area": str(data.get("area") or "").strip()[:80], "phone": str(data.get("phone") or "").strip()[:40],
                 "collections": cols}
        self._write(m["business"], "directory.json", entry)
        self._audit(m["user"]["id"], "business.directory", "listed" if entry["listed"] else "unlisted")
        return entry

    def search_directory(self, m, query):
        words = [w for w in re.split(r"\s+", str(query or "").lower()) if len(w) > 1][:8]
        if not words:
            return {"results": []}
        out = []
        if not self.root.exists():
            return {"results": []}
        for d in sorted(self.root.iterdir()):
            if not d.is_dir() or d.name == m["business"] or not BUSINESS_RE.match(d.name):
                continue
            entry = self._read(d.name, "directory.json", {})
            if not entry.get("listed"):
                continue
            for cid in entry.get("collections", []):
                try:
                    with self.records.at_root(d / "records"):
                        data = self.records._load(cid)
                except ValueError:
                    continue
                if not data or data.get("kind") not in LISTABLE_KINDS:
                    continue
                for r in data.get("rows", []):
                    if r.get("parts"):
                        continue                          # dishes and kits are not stock items
                    hay = " ".join(str(r.get(k) or "") for k in ("name", "part_no", "sku", "make", "model", "category")).lower()
                    if all(w in hay for w in words):
                        out.append({"business": entry.get("name"), "area": entry.get("area"), "phone": entry.get("phone"),
                                    "item": r.get("name") or r.get("part_no"), "part_no": r.get("part_no") or r.get("sku") or "",
                                    "price": r.get("price"), "in_stock": (r.get("qty") or 0) > 0})
                        if len(out) >= 20:
                            return {"results": out}
        out.sort(key=lambda x: not x["in_stock"])
        return {"results": out}

    # ---- export and import (server <-> PC) ---------------------------------------
    def export(self, m):
        self._owner(m)
        rdir = self._dir(m["business"]) / "records"
        cols = []
        with self.records.at_root(rdir):
            for c in self.records.list_collections():
                d = self.records._load(c["collection"])
                cols.append({"collection": c["collection"], "name": d.get("name"), "kind": d.get("kind"),
                             "schema": d.get("schema"), "rows": d.get("rows", [])})
        team = self._team(m["business"])
        return {"format": "assimilis-business/1", "business": m["business"], "exported": time.time(),
                "positions": team["positions"], "directory": self._read(m["business"], "directory.json", {}), "collections": cols}

    def import_(self, m, data):
        self._owner(m)
        if not isinstance(data, dict) or data.get("format") != "assimilis-business/1":
            raise ValueError("Not an Assimilis business export")
        made = []
        with self.records.at_root(self._dir(m["business"]) / "records"):
            for c in (data.get("collections") or [])[:200]:
                cid = c.get("collection")
                existing = self.records._load(cid) if self.records.COLLECTION_RE.match(str(cid or "")) else None
                if existing and existing.get("rows"):
                    continue                              # never overwrite live records
                self.records.create(cid, c.get("name") or cid, c.get("schema"), c.get("kind") or "")
                for r in (c.get("rows") or [])[: self.records.MAX_ROWS]:
                    vals = {f["key"]: r.get(f["key"]) for f in self.records.get(cid)["schema"] if f["key"] in r}
                    self.records.add(cid, vals, by="import")
                made.append(cid)
        for name, pos in (data.get("positions") or {}).items():
            try:
                self.set_position(m, name, pos)
            except ValueError:
                pass
        self._audit(m["user"]["id"], "business.import", f"{len(made)} collections")
        return {"imported": made}

    # ---- HTTP -----------------------------------------------------------------------
    def response(self, actor, method, resource, query, body):
        m = self.membership(actor)
        parts = [p for p in resource.split("/") if p]
        try:
            if method == "GET" and parts == ["me"]:
                pos_name = "" if m["owner"] else self._settle(m["business"])["members"].get(m["user"]["id"], "")
                pos = None if m["owner"] else self._team(m["business"])["positions"].get(pos_name)
                role = self.role_of(m)
                return 200, {"business": m["business"], "owner": m["owner"], "position": "Owner" if m["owner"] else pos_name,
                             "access": None if m["owner"] else (pos or {}).get("access", {}),
                             "tier": "owner" if m["owner"] else (role or {}).get("tier", ""), "role": role,
                             "directory": self._read(m["business"], "directory.json", {"listed": False})}
            if method == "POST" and parts == ["records"]:
                return self.records_op(m, body)
            if method == "GET" and parts == ["roles"]:
                return 200, {"tiers": list(role_policy.TIERS), "templates": role_policy.templates(),
                             "approvals": list(role_policy.APPROVALS), "canvases": list(role_policy.CANVASES)}
            if method == "POST" and parts == ["audit"]:
                return 200, self.log_agent(m, body)
            if method == "GET" and parts == ["audit"]:
                raw = str((query.get("limit") or ["200"])[0])
                return 200, self.audit(m, int(raw) if raw.isdigit() else 200)
            if method == "GET" and parts == ["people"]:
                return 200, self.people(m, actor)
            if method == "GET" and parts == ["plugins"]:
                return 200, self.plugins(m)
            if method == "GET" and len(parts) == 3 and parts[0] == "plugins" and parts[2] == "access":
                if self.plugin_access(m, parts[1]):        # nginx auth_request: any 2xx lets the request through
                    return 200, {"id": parts[1], "allowed": True}
                return 403, {"error": "not_allowed"}       # 403, never 404, so nginx refuses instead of failing
            if method == "POST" and len(parts) == 2 and parts[0] == "plugins":
                return 200, self.set_plugin_allow(m, parts[1], body)
            if method == "POST" and len(parts) == 2 and parts[0] == "positions":
                return 200, {"position": self.set_position(m, parts[1], body)}
            if method == "DELETE" and len(parts) == 2 and parts[0] == "positions":
                return 200, self.delete_position(m, parts[1])
            if method == "POST" and len(parts) == 2 and parts[0] == "people":
                return 200, self.assign(m, parts[1], body.get("position"))
            if method == "POST" and parts == ["invite"]:
                return 201, {"invite": self.invite(m, actor, body.get("position"), body.get("ttl_seconds", 86400))}
            if method == "POST" and parts == ["directory"]:
                return 200, {"directory": self.set_directory(m, body)}
            if method == "GET" and parts == ["directory"]:
                q = (query.get("q") or [""])[0]
                return 200, self.search_directory(m, q[:120])
            if method == "GET" and parts == ["export"]:
                return 200, self.export(m)
            if method == "POST" and parts == ["import"]:
                return 200, self.import_(m, body)
        except self.records.RecordsError as exc:
            return 400, {"error": str(exc)}
        except ValueError as exc:
            return 400, {"error": str(exc)}
        return 404, {"error": "not_found"}
