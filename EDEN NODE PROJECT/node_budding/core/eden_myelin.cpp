// Myelin: protect what worked. Each right answer wraps the wires that carried it a little more,
// up to sheath_max (by default 80% of the wire fixed, 20% left plastic); a wrong answer thins the
// sheath on the wires that misled it, so a wrong habit can still be unlearned.
#include "eden.hpp"

namespace nb {

static void grow(Conn& c, const EdenParams& P) { c.sheath += P.sheath_grow * (P.sheath_max - c.sheath); }

void EdenBrain::wrap_path(int cls) {
    std::vector<int> on;
    for (int uid : paths[cls]) { int n = node_by_uid(uid); if (n >= 0) on.push_back(n); }
    on.push_back(outputs[cls]);
    // only wires that pushed toward this answer; wrapping every active wire and the biases too was
    // measured: it slowed learning and protected nothing
    for (int n : on)
        for (int c : nodes[n].inc) {
            Conn& k = conns[c];
            if (k.w * nodes[k.from].act <= 0) continue;
            grow(k, P);
            stats.sheath_wraps++;
        }
}

void EdenBrain::thin_sheath(int wrong, int right) {
    std::vector<int> on{outputs[wrong]};
    if (right >= 0) on.push_back(outputs[right]);
    for (int uid : paths[wrong]) { int n = node_by_uid(uid); if (n >= 0) on.push_back(n); }
    for (int n : on)
        for (int c : nodes[n].inc) conns[c].sheath *= P.sheath_thin;
    stats.sheath_thins++;
}

// the observer and myelin neurons exist only while their idea is on; each takes one neuron slot
void EdenBrain::organs() {
    if (ideas.observer && observer < 0 && room()) observer = add_node(NK::Obs, "OBS", -1);
    if (!ideas.observer && observer >= 0) { remove_node(observer); observer = -1; }
    if (ideas.myelin && myelin_node < 0 && room()) myelin_node = add_node(NK::Mye, "MYE", -2);
    if (!ideas.myelin && myelin_node >= 0) { remove_node(myelin_node); myelin_node = -1; }
}

}  // namespace nb
