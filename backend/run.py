import os
import sys

try:
    from app import create_app
except ImportError as error:  # a package is missing, or installed into a different Python
    missing = getattr(error, "name", None) or str(error)
    sys.exit(
        f"\nCannot start: the Python package '{missing}' is not available to this Python:\n"
        f"    {sys.executable}\n\n"
        "Install everything with THE SAME Python that runs the shop (do not use plain 'pip'):\n\n"
        f'    "{sys.executable}" -m pip install -r requirements.txt\n\n'
        "Then start again with:  python run.py\n"
    )

app = create_app()

if __name__ == "__main__":
    # Development server. Listens on this computer only; set HOST=0.0.0.0 to share it on your network.
    # For production use:  gunicorn wsgi:app
    app.run(
        debug=app.config["APP_ENV"] != "production",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "5000")),
    )
