# 🌟 Nexus Email Assistant

An ultra-sleek, AI-driven inbox workspace designed to combat email fatigue. Nexus dynamically sorts conversation streams, scores message importance, generates bulleted summaries, and provides visual analytics in a premium dark-themed dashboard.

---

## ⚡ Key Highlights

* **🧠 Smart Priority Grading**: Automatically grades incoming messages from `0` to `100` and filters them by importance, keeping critical items at the forefront.
* **📂 Automated Categorization**: Instantly labels conversations into *Primary*, *Updates*, *Promotions*, or *Social* views.
* **💬 One-Click Smart Replies**: Generates context-appropriate quick response drafts that insert directly into the composer box.
* **🔍 Semantic Search**: Combines keyword search with semantic matching to scan email subjects and contents using float embedding values.
* **📊 Workload Analytics**: Visualizes inbox volume trends (Line Chart) and folder distribution (Pie Chart) via interactive charts.

---

## ⚠️ Known Limitations & Current Behavior

* **Sent Mail View**: The system currently tracks self-sent emails and summarizes the response contents, rather than displaying destination-recipient details in the central list layouts. This is a known visualization constraint of the active preview version.
* **AI Engine Fallback**: If no OpenAI or Gemini API key is configured, Nexus runs local heuristic models to analyze, score, and summarize emails.

---

## 🚀 Quick Start Guide

### 1. Pre-requisites
- **Node.js** (v18+)
- **Python** (v3.10+)

### 2. Dependency Installation
Initialize package repositories for both the orchestrator root and the React application:
```bash
npm run install:all
```

### 3. Setup Virtual Environment
Run package setup inside the Python folder:
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### 4. Running Nexus
Start the backend server (FastAPI) and frontend (Vite React) concurrently:
```bash
npm run dev
```
Navigate to [http://localhost:5173](http://localhost:5173), sign up, and click **Simulate Inbox** to seed sample data and watch the AI prioritize your workspace.
