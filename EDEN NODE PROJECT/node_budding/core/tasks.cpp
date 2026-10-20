// What the brains are taught, and how they are tested.
#include <algorithm>
#include <stdexcept>

#include "nodebud.hpp"

namespace nb {

Example lights_example(int mask) {
    Example e;
    e.x.assign(10, 0.0);
    e.key.assign(10, '0');
    int k = 0;
    for (int i = 0; i < 10; i++)
        if (mask >> i & 1) { e.x[i] = 1; e.key[i] = '1'; k++; }
    e.y = k;
    return e;
}

Example recite_example(int n) {
    Example e;
    e.x.assign(10, 0.0);
    e.x[n] = 1;
    e.y = n + 1;
    e.key = "after-" + std::to_string(n);
    return e;
}

template <class T> static void shuffle(std::vector<T>& v, Rng& r) {
    for (int i = int(v.size()) - 1; i > 0; i--) std::swap(v[i], v[r.below(i + 1)]);
}

namespace {

// Count the lights. For counts 2-8, 20% of the patterns never appear in lessons and form the
// test, so passing means it generalized, not that it memorized patterns. Counts 0, 1, 9 and 10
// have only 1 or 10 patterns, too few to hold any back, so all of them are taught and tested.
// (Held out, a lamp never seen alone stays unlearned for 30,000+ lessons by every brain.)
class Lights : public Task {
public:
    explicit Lights(uint32_t seed) {
        name = "lights";
        Rng r(seed ^ 0x5bd1e995u);
        std::vector<std::vector<int>> group(11);
        for (int m = 0; m < 1024; m++) {
            int k = 0;
            for (int i = 0; i < 10; i++) k += m >> i & 1;
            group[k].push_back(m);
        }
        train.resize(11);
        for (int k = 0; k <= 10; k++) {
            auto& g = group[k];
            shuffle(g, r);
            size_t held = g.size() >= 20 ? (g.size() + 4) / 5 : 0;
            std::vector<int> test_masks(g.begin(), g.begin() + held);
            train[k].assign(g.begin() + held, g.end());
            if (!held) test_masks = g;
            for (size_t i = 0; i < test_masks.size() && i < 20; i++) test.push_back(lights_example(test_masks[i]));
        }
    }
    Example sample(Rng& r) const override {
        const auto& g = train[r.below(11)];
        return lights_example(g[r.below(int(g.size()))]);
    }
    std::string describe() const override {
        return "Count the lights: 10 lamps, some lit; answer how many (0-10). Counts 2-8 are tested on light patterns never shown in lessons.";
    }
    std::vector<std::vector<int>> train;
};

class Recite : public Task {
public:
    Recite() {
        name = "recite";
        for (int n = 0; n < 10; n++) test.push_back(recite_example(n));
    }
    Example sample(Rng& r) const override { return recite_example(r.below(10)); }
    std::string describe() const override {
        return "Say the next number: eye n is lit, answer n+1. Ten facts, so memory can win it outright.";
    }
};

class Custom : public Task {
public:
    Custom(const Dataset& d, uint32_t seed) {
        name = "custom:" + d.name;
        n_in = d.n_in;
        n_out = d.n_out;
        counting = false;
        Rng r(seed ^ 0x2545F491u);
        std::vector<std::vector<int>> by_class(n_out);
        for (int i = 0; i < int(d.examples.size()); i++) by_class[d.examples[i].y].push_back(i);
        for (auto& g : by_class) {
            shuffle(g, r);
            size_t held = g.size() >= 2 ? std::max<size_t>(1, g.size() / 5) : 0;
            for (size_t i = 0; i < g.size(); i++)
                (i < held ? test : train).push_back(d.examples[g[i]]);
        }
        if (train.empty()) throw std::runtime_error("dataset needs at least one training example");
    }
    Example sample(Rng& r) const override { return train[r.below(int(train.size()))]; }
    std::string describe() const override {
        return name + ": " + std::to_string(n_in) + " inputs, " + std::to_string(n_out) + " answers, " +
               std::to_string(train.size()) + " lesson examples, " + std::to_string(test.size()) + " held-out test examples.";
    }
    std::vector<Example> train;
};

}  // namespace

std::unique_ptr<Task> make_task(const RaceConfig& c) {
    if (c.task == "lights") return std::make_unique<Lights>(c.seed);
    if (c.task == "recite") return std::make_unique<Recite>();
    if (c.task == "custom") {
        if (!c.dataset) throw std::runtime_error("task 'custom' needs a dataset");
        return std::make_unique<Custom>(*c.dataset, c.seed);
    }
    throw std::runtime_error("unknown task '" + c.task + "' (use lights, recite or custom)");
}

Score score_brain(Brain& b, const Task& task, double pass) {
    Score s;
    s.per.assign(task.n_out, NAN);
    std::vector<int> ok(task.n_out, 0), n(task.n_out, 0);
    int right = 0;
    for (const auto& it : task.test) {
        n[it.y]++;
        if (b.answer(it) == it.y) { ok[it.y]++; right++; }
    }
    s.accuracy = task.test.empty() ? 0 : double(right) / task.test.size();
    bool all = true;
    for (int k = 0; k < task.n_out; k++) {
        if (!n[k]) continue;
        s.per[k] = double(ok[k]) / n[k];
        if (s.per[k] < pass) all = false;
    }
    s.solved = all;
    if (task.name == "recite") {
        int reach = 0;
        while (reach < 10 && s.per[reach + 1] >= 1) reach++;
        s.reach = reach;
        s.solved = reach == 10;
    } else if (task.counting) {
        int reach = -1;
        for (int k = 0; k < task.n_out && s.per[k] >= pass; k++) reach = k;
        s.reach = reach;
    }
    return s;
}

}  // namespace nb
