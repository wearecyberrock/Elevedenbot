"""Stand-in for the two parts of langchain_core that LangChain's text splitters import (ours).

langchain-text-splitters (MIT, `../../vendor/langchain_text_splitters/`) runs as it is. It imports `Document` and
`BaseDocumentTransformer` from `langchain_core.documents`, and the `beta` and `deprecated` decorators from
`langchain_core._api`. langchain_core itself pulls in pydantic models, serialisation and tracing that the splitters
never use, so only those four names are given here. Only used when langchain_core isn't installed.
"""
