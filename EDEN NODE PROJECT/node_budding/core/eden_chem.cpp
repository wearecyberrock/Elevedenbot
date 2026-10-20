// Chemistry and the observer: nodenites drift as noise, gather on paths that earn reward,
// raise learning where they gather and try weak wires. The observer node watches reward and
// writes DNA instructions: how many nodenites to make, when to calm down, what to remember
// long-term, and where to grow a better path.
#include <algorithm>
#include <sstream>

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
    for (int m : ram)
        if (nodes[m].entries[0].hits >= P.remember_hits) text += "REMEMBER " + nodes[m].id + "\n";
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
    }
    std::string text;
    for (auto& l : lines) text += l + "\n";
    execute(text, "observer");
    nodes[observer].act = std::min(1.0, 0.25 * double(lines.size()));
}

}  // namespace nb
