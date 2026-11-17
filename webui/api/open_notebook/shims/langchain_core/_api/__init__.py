"""`beta` and `deprecated`, as the text splitters use them (ours): markers only, so each leaves the class or function
as it is, as langchain_core's do apart from the warning they print."""


def beta(*args, **kwargs):
    def mark(obj):
        return obj
    return mark


def deprecated(*args, **kwargs):
    def mark(obj):
        return obj
    return mark
