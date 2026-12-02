import numpy as np
import matplotlib.pyplot as plt
import pandas as pd
from sklearn.linear_model import LinearRegression
import json


def make_plot(x, y, title: str):
    fig, ax = plt.subplots(figsize=(6, 4))
    ax.plot(x, y, label="data")
    ax.set_title(title)
    ax.legend()
    plt.tight_layout()
    plt.savefig("out.png")
    return float(np.mean(y))


x = np.linspace(0.0, 1.0, 5)
y = x ** 2
print(make_plot(x, y, "squares"))
plt.plot(x, y)
plt.show()

df = pd.read_csv("data.csv")
model = LinearRegression()
model.fit(df[["a"]], df["b"])
config = json.loads('{"a": 1}')
print(len(x))
