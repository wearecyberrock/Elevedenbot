"""Delegate ('do it for me') versus learn ('teach me', 'I tried') classifier for assistant requests."""
import re

DELEGATE = ('write my', 'write me', 'do my', 'do it for me', 'just do', 'just give me', 'just write', 'give me the answer',
            'give me the answers', 'finish my', 'complete my', 'solve this for me', 'solve it for me', 'can you just',
            'make me a', 'make my', 'answer these', 'answer this for me', 'type up my', 'do the assignment', 'do this assignment',
            'write the essay', 'write an essay for', 'fix it for me', 'code it for me', 'generate my')
LEARN = ('teach me', 'explain', 'how do i', 'how does', 'how do you', 'why does', 'why is', 'i tried', "i've tried", 'ive tried',
         'help me understand', 'what is wrong with my', "what's wrong with my", 'whats wrong with my', 'check my', 'review my',
         'give me a hint', 'hint', 'walk me through', 'show me how', 'quiz me', 'where did i go wrong', 'is my answer', 'my attempt')


def classify(text):
    """('delegate'|'learn'|'neutral', confidence)."""
    if not isinstance(text, str) or not text.strip():
        return 'neutral', 0.5
    t = ' ' + re.sub(r'\s+', ' ', text.lower()) + ' '
    d = sum(1 for k in DELEGATE if k in t)
    l = sum(1 for k in LEARN if k in t)
    if d > l:
        return 'delegate', min(0.95, 0.7 + 0.1 * (d - l))
    if l > d:
        return 'learn', min(0.95, 0.7 + 0.1 * (l - d))
    if d and l:
        return 'learn', 0.6
    return 'neutral', 0.6


def share(labels):
    d = sum(1 for x in labels if x == 'delegate')
    l = sum(1 for x in labels if x == 'learn')
    return d / (d + l) if d + l else 0.0
