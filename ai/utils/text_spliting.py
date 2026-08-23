from langchain_text_splitters import RecursiveCharacterTextSplitter
from typing import List
import os 
from opik import track
from src.config.app_config import settings

@track(name="Getting document chunks", project_name=settings.project_name)
def get_docs_chunks(data, file_path: str):
    """Split documents into docs chunks"""
    _, ext = os.path.splitext(file_path)
    ext = ext.lower()
    if ext in ['.docx', '.pptx']:
        text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
        docs = text_splitter.split_documents(data)
        return docs
    elif ext in ['.json']:
        text_splitter = RecursiveCharacterTextSplitter(chunk_size=2000, chunk_overlap=400)
        all_docs = []  
        
        for i in range(len(data)):
            meta = {"source": file_path, "ID": data[i]["id"]}
            # create documents for current item only
            current_docs = text_splitter.create_documents([data[i]["text"]], metadatas=[meta])
            all_docs.extend(current_docs)  
        return all_docs  # return all_docs
    else:
        text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
        meta = {"source": file_path}
        docs = text_splitter.create_documents([data], metadatas=[meta])
        return docs

@track(name="Getting text chunks", project_name=settings.project_name)
def get_texts_chunks(text: str, chunk_size: int=100 ) -> List[str]:
        """Split text into chunks of specified size."""
        if not text or not text.strip():
            return []
        
        text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=chunk_size,
            chunk_overlap=0,
            separators=["\n\n", "\n", ". ", "۔ ", "؟ ", "! ", "، ", ", ", " ", "? ", ""],
            keep_separator="end"
        )
        return text_splitter.split_text(text)