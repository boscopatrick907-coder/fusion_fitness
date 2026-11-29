#!/usr/bin/env python
"""Django's command-line tool. Uses the development settings by default."""
import os
import sys
from pathlib import Path

from dotenv import load_dotenv


def main():
    # Read backend/.env if it exists (never commit that file).
    load_dotenv(Path(__file__).resolve().parent / ".env")
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")
    from django.core.management import execute_from_command_line

    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
