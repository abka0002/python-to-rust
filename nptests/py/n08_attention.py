"""Pieces of a transformer block in NumPy: softmax with keepdims, attention, layer norm, a causal mask."""
import numpy as np


def softmax(x, axis=-1):
    e = np.exp(x - np.max(x, axis=axis, keepdims=True))
    return e / np.sum(e, axis=axis, keepdims=True)


def scaled_dot_product_attention(Q, K, V):
    d_k = K.shape[-1]
    scores = Q @ K.T / np.sqrt(d_k)
    weights = softmax(scores)
    return weights @ V, weights


def positional_encoding(seq_len, d_model):
    pe = np.zeros((seq_len, d_model))
    for pos in range(seq_len):
        for i in range(0, d_model, 2):
            angle = pos / 10000 ** (i / d_model)
            pe[pos, i] = np.sin(angle)
            pe[pos, i + 1] = np.cos(angle)
    return pe


def layer_norm(x, eps=1e-6):
    mean = x.mean(axis=-1, keepdims=True)
    std = x.std(axis=-1, keepdims=True)
    return (x - mean) / (std + eps)


def relu(x):
    return np.maximum(0, x)


def feed_forward(x, W1, b1, W2, b2):
    return relu(x @ W1 + b1) @ W2 + b2


seq_len, d_model = 4, 6
X = np.arange(seq_len * d_model, dtype=float).reshape(seq_len, d_model) / 10.0
pe = positional_encoding(seq_len, d_model)
H = X + pe
out, weights = scaled_dot_product_attention(H, H, H)
print(out.shape, weights.shape)
print([round(float(v), 6) for v in weights.sum(axis=1)])
print([round(float(v), 4) for v in layer_norm(out)[0]])
W1 = np.ones((d_model, 3)) * 0.1
b1 = np.zeros(3)
W2 = np.ones((3, d_model)) * 0.2
b2 = np.full(d_model, 0.5)
y = feed_forward(layer_norm(out), W1, b1, W2, b2)
print(y.shape, round(float(y.mean()), 5), round(float(y.max()), 5))
mask = np.triu(np.ones((seq_len, seq_len)), k=1)
print(mask.tolist(), np.tril(np.ones((3, 3)), k=-1).tolist(), np.triu(np.arange(9).reshape(3, 3)).tolist())
print(int(np.argmax(weights[0])), weights[0].tolist()[:2] == weights[0, :2].tolist())
