"""Two-way conversations and reply times from hashed metadata only. No contact text is ever stored."""
from statistics import median

REPLY_WINDOW = 6 * 3600


def daily(rows):
    """rows: [(at, 'own'|'contact', conversation_ref)] for one day, self-chat excluded."""
    convs = {}
    for at, who, conv in sorted(rows):
        if conv:
            convs.setdefault(conv, []).append((at, who))
    two_way, replies = 0, []
    incoming = outgoing = replied_conversations = awaiting = 0
    for msgs in convs.values():
        if {'own', 'contact'} <= {w for _, w in msgs}:
            two_way += 1
        pending, replied = None, False
        for at, who in msgs:
            if who == 'contact':
                incoming += 1
                if pending is None:
                    pending = at
            elif who == 'own':
                outgoing += 1
                if pending is not None:
                    replied = True
                    if at - pending <= REPLY_WINDOW:
                        replies.append((at - pending) / 60)
                    pending = None
        replied_conversations += int(replied)
        awaiting += int(pending is not None)
    reply = median(replies) if replies else None
    score = min(60.0, two_way * 12.0)
    if reply is not None:
        score += 40.0 * max(0.0, 1 - max(0.0, reply - 30) / 330)
    return dict(two_way=two_way, conversations=len(convs), reply_median_min=round(reply, 1) if reply is not None else None,
                incoming_messages=incoming, outgoing_messages=outgoing,
                replied_conversations=replied_conversations, awaiting_reply_conversations=awaiting,
                score=round(min(100.0, score), 1))
