"""`Document` and `BaseDocumentTransformer`, as the text splitters use them (ours; see the package's docstring)."""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Optional, Sequence


class Document:
    """A piece of text and its metadata: `page_content`, `metadata` and an optional `id`, as in langchain_core."""

    def __init__(self, page_content: str = "", metadata: Optional[dict] = None, id: Optional[str] = None, **kwargs: Any):
        self.page_content = str(page_content)
        self.metadata = dict(metadata or {})
        self.id = id
        self.type = "Document"

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Document) and (self.page_content, self.metadata, self.id) == (
            other.page_content, other.metadata, other.id)

    def __repr__(self) -> str:
        return f"Document(page_content={self.page_content!r}, metadata={self.metadata!r})"


class BaseDocumentTransformer(ABC):
    """What a splitter is to langchain_core: something that turns documents into documents."""

    @abstractmethod
    def transform_documents(self, documents: Sequence[Document], **kwargs: Any) -> Sequence[Document]:
        ...

    async def atransform_documents(self, documents: Sequence[Document], **kwargs: Any) -> Sequence[Document]:
        return self.transform_documents(documents, **kwargs)
