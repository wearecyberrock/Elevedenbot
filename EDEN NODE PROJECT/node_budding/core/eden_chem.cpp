// Chemistry and the observer: nodenites drift as noise, gather on paths that earn reward,
// raise learning where they gather and try weak wires. The observer node watches reward and
// writes DNA instructions: how many nodenites to make, when to calm down, what to remember
// long-term, and where to grow a better path.
#include <algorithm>
#include <sstream>
#include <unordered_set>

#include "eden.hpp"

namespace nb {

void EdenBrain::spawn_nite(int node) {
    if (node < 0) return;
    nites.push_back({node, 0});
    stats.nites_born++;
}

void EdenBrain::step_nites() {
    for (int h : hidden) { nodes[h].nites = 0; nodes[h].scent *= 0.99; }
    if (hidden.empty()) { nites.clear(); return; }
    nite_acc += nite_prod;
    while (nite_acc >= 1) {
        nite_acc -= 1;
        if (int(nites.size()) < P.nite_max) spawn_nite(hidden[r.below(int(hidden.size()))]);
    }
    std::vector<Nite> keep;
    std::vector<int> nb;
    std::vector<double> wt;
    for (auto nt : nites) {
        if (++nt.age > P.nite_life || nt.node < 0 || !nodes[nt.node].alive) continue;
        if (r.next() < P.nite_move) {
            nb.clear(); wt.clear();
            const Node& at = nodes[nt.node];
            for (int c : at.inc) if (nodes[conns[c].from].kind == NK::Hid) nb.push_back(conns[c].from);
            for (int c : at.outg) if (nodes[conns[c].to].kind == NK::Hid) nb.push_back(conns[c].to);
            if (nb.empty() || r.next() < 0.1) nt.node = hidden[r.below(int(hidden.size()))];  // random drift
            else {
                double total = 0;
                for (int n : nb) { wt.push_back(0.05 + nodes[n].credit + 0.2 * nodes[n].scent); total += wt.back(); }
                double u = r.next() * total;
                for (size_t i = 0; i < nb.size(); i++) { u -= wt[i]; if (u <= 0) { nt.node = nb[i]; break; } }
            }
        }
        if (growth_ok() && r.next() < P.nite_wire) {
            // a weak trial wire: training decides if it stays
            if (r.next() < 0.5) {
                int from = inputs[r.below(n_in)];
                if (can_connect(from, nt.node)) { add_conn(from, nt.node, r.next() < 0.5 ? -0.02 : 0.02, CK::Nite); stats.nite_wires++; }
            } else {
                int to = outputs[r.below(n_out)];
                if (can_connect(nt.node, to)) { add_conn(nt.node, to, r.next() < 0.5 ? -0.02 : 0.02, CK::Nite); stats.nite_wires++; }
            }
        }
        keep.push_back(nt);
    }
    nites.swap(keep);
    for (auto& nt : nites) nodes[nt.node].nites++;
}

static std::string fmt2(double v) {
    std::ostringstream o;
    o.precision(3);
    o << v;
    return o.str();
}

// the observer's fast loop: a short-term memory that came back is worth keeping long-term
void EdenBrain::observe_memory() {
    if (observer < 0 || !ideas.ltm) return;
    std::string text;
    for (int m : ram) {
        int hits_req = P.pattern_focus > 0.5 ? 1 : P.remember_hits;
        if (nodes[m].entries[0].hits >= hits_req) text += "REMEMBER " + nodes[m].id + "\n";
    }
    if (!text.empty()) execute(text, "observer");
}

void EdenBrain::observe() {
    if (observer < 0) return;
    stats.observer_runs++;
    std::vector<std::string> lines;
    if (ideas.nodenites) lines.push_back("SET nodenites " + fmt2(0.02 + 0.10 * err_ema));
    if (!calm && err_ema < P.calm_on_err) lines.push_back("SET calm on");
    else if (calm && err_ema > P.calm_off_err) lines.push_back("SET calm off");
    if (growth_ok()) {
        int worst = -1;
        for (int k = 0; k < n_out; k++)
            if (class_seen[k] >= 20 && class_reward[k] < 0.85 && (worst < 0 || class_reward[k] < class_reward[worst])) worst = k;
        if (worst >= 0) {
            int best = -1;
            double best_s = 0.05;
            for (int h : hidden) {
                const Node& n = nodes[h];
                if (n.in_tour || lessons - n.born < P.bud_min_age) continue;
                double s = std::fabs(n.aff[worst] - n.aff_all) * (0.2 + n.credit);
                if (s > best_s) { best_s = s; best = h; }
            }
            bool can_grow = room() && int(tours.size()) <= P.max_tours;
            if (can_grow && ideas.budding && best >= 0)
                lines.push_back("BUD " + nodes[best].id + " to improve answer " + std::to_string(worst));
            else if (can_grow)
                lines.push_back("GROW class=" + std::to_string(worst));
            bool sent = !ideas.memnites;
            for (auto* list : {&ram, &ltm})
                for (int m : *list)
                    for (const auto& e : nodes[m].entries)
                        if (!sent && e.y == worst && !e.absorbed) { lines.push_back("SEND " + e.id); sent = true; }
        }

        // Observer Dual Processing: branch free uncommitted nodes or duplicate them for a secondary struggling pattern
        if (P.dual_proc > 0.5) {
            int worst2 = -1;
            for (int k = 0; k < n_out; k++) {
                if (k == worst) continue;
                if (class_seen[k] >= 20 && class_reward[k] < 0.85 && (worst2 < 0 || class_reward[k] < class_reward[worst2])) worst2 = k;
            }
            if (worst2 >= 0) {
                std::unordered_set<int> committed;
                for (int k = 0; k < n_out; k++) {
                    if (class_reward[k] >= 0.85) {
                        for (int uid : paths[k]) {
                            int idx = node_by_uid(uid);
                            if (idx >= 0) committed.insert(idx);
                        }
                    }
                }
                for (auto* list : {&ram, &ltm}) {
                    for (int m : *list) {
                        for (const auto& e : nodes[m].entries) {
                            for (int uid : e.path) {
                                int idx = node_by_uid(uid);
                                if (idx >= 0) committed.insert(idx);
                            }
                        }
                    }
                }
                std::vector<int> free_nodes;
                for (int h : hidden) {
                    if (!committed.count(h) && !nodes[h].in_tour) free_nodes.push_back(h);
                }
                if (free_nodes.size() >= 2) {
                    int f1 = free_nodes[0], f2 = free_nodes[1];
                    if (nodes[f1].order > nodes[f2].order) std::swap(f1, f2);
                    if (can_connect(f1, f2) && find_conn(f1, f2) < 0) {
                        lines.push_back("WIRE " + nodes[f1].id + ">" + nodes[f2].id + " +0.05");
                    }
                }
                if (!free_nodes.empty()) {
                    int fn = free_nodes[0];
                    int out_target = outputs[worst2];
                    if (can_connect(fn, out_target) && find_conn(fn, out_target) < 0) {
                        lines.push_back("WIRE " + nodes[fn].id + ">" + nodes[out_target].id + " +0.05");
                    }
                    if (room() && ideas.budding && int(tours.size()) <= P.max_tours && lessons - nodes[fn].born >= P.bud_min_age) {
                        lines.push_back("BUD " + nodes[fn].id + " to dual-process answer " + std::to_string(worst2));
                    }
                } else if (room()) {
                    lines.push_back("GROW class=" + std::to_string(worst2));
                }
            }
        }
    }
    std::string text;
    for (auto& l : lines) text += l + "\n";
    execute(text, "observer");
    nodes[observer].act = std::min(1.0, 0.25 * double(lines.size()));
}

}  // namespace nb
