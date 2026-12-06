# GameHub - getDataset.py
# Downloads the board-games dataset from Kaggle into data/.
# Author: Mathias Aubry
import kagglehub
from pathlib import Path

# Download the dataset into the project's data directory, unless it is already there.
data_dir = Path(__file__).resolve().parent / "data"
dataset_file = data_dir / "bgg_dataset.csv"

if dataset_file.exists():
    print("Dataset already present:", dataset_file)
    print("Skipping dataset download.")
    exit(0)

data_dir.mkdir(exist_ok=True)
path = kagglehub.dataset_download("andrewmvd/board-games", output_dir=str(data_dir))

print("Path to dataset files:", path)
