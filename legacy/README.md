# Earlier Memory Lab model

This directory preserves the [previous revision](https://github.com/Manish-rin/Memory-Lab-Spaced-Repetition-Scheduler/tree/c146e4305d1773f0528328c90bb2495cfd2c0ef0) for comparison. Its classifier, saved models and evaluation plots belong to the earlier scheduler. Its metrics describe that model only.

- [server.py](server.py) serves the earlier [interface](static/index.html) and loads the stored classifier.
- [src](src/) contains the original data preparation notebooks, feature code, training and evaluation scripts.
- [models](models/), [images](images/) and [reports](reports/) retain the original artifacts.

Use the [current planner](../README.md#quick-start) for SSP-MMC. Its dependencies are separate from those of this archive. The archived server loads a serialized Joblib model at import time. Load only trusted model files in a compatible environment.
