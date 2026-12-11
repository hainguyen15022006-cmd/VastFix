from collections import OrderedDict
from threading import Lock
import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("onnxruntime")
pytest.importorskip("tokenizers")

from app.embedding import E5Scorer


def test_content_cache_eviction_and_model_identity():
    scorer = E5Scorer.__new__(E5Scorer)
    scorer.cache = OrderedDict()
    scorer.cache_size = 2
    calls = []
    def encode(texts, prefix):
        calls.append((texts, prefix))
        return np.asarray([[len(text), 1.0] for text in texts])
    scorer.encode = encode
    scorer.cached_encode(["one", "two"], "passage: ")
    scorer.cached_encode(["one"], "passage: ")
    assert len(calls) == 1
    scorer.cached_encode(["changed"], "passage: ")
    assert len(scorer.cache) == 2
    assert all(key[2] != "two" for key in scorer.cache)
    scorer.version = "new-model"
    scorer.cached_encode(["one"], "passage: ")
    assert len(calls) == 3


def test_centroid_ignores_repeated_identical_reports():
    scorer = E5Scorer.__new__(E5Scorer)
    scorer.lock = Lock()
    scorer.cache = OrderedDict()
    scorer.cache_size = 10
    scorer.encode = lambda texts, prefix: np.asarray([[1., 0.] if text == "a" else [0., 1.] for text in texts])
    assert scorer.centroid_similarities("a", [["a", "b"]]) == scorer.centroid_similarities("a", [["a", "a", "b"]])
