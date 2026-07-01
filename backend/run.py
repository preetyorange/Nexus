import uvicorn
import os

if __name__ == "__main__":
    port = int(os.getenv("PORT", 8000))
    # Load app with host 0.0.0.0 to enable local dev connections
    uvicorn.run("app.main:app", host="0.0.0.0", port=port, reload=True)
