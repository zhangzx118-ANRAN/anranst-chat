#!/usr/bin/env python3
"""
Embed ANRANST Chat Widget into all HTML pages.
Inserts <script async src="...widget-loader.js" data-site-id="anranst-com"></script> before </body>
"""

import os
import sys
import re
from pathlib import Path

# Configuration
SITE_ROOT = Path(r"E:\FangcloudV2\安然\业务\营销\网站\耐磨件\2026")
CHAT_SERVER_URL = "http://localhost:3100"  # Will be updated to production URL later
SITE_ID = "anranst-com"

# The script tag to inject
WIDGET_TAG = f'<script async src="{CHAT_SERVER_URL}/widget/widget-loader.js" data-site-id="{SITE_ID}"></script>'
# Marker to detect already-injected pages
MARKER = "widget-loader.js"

# Stats
stats = {
    "total_html": 0,
    "already_injected": 0,
    "injected": 0,
    "skipped_no_body": 0,
    "errors": 0,
}

def inject_widget(filepath):
    """Inject widget loader into a single HTML file."""
    stats["total_html"] += 1
    
    try:
        # Read file with encoding detection
        content = None
        for enc in ["utf-8", "utf-8-sig", "gbk", "gb2312", "latin-1"]:
            try:
                with open(filepath, "r", encoding=enc) as f:
                    content = f.read()
                break
            except (UnicodeDecodeError, UnicodeError):
                continue
        
        if content is None:
            stats["errors"] += 1
            print(f"  ERROR: Could not read {filepath}")
            return
        
        # Check if already injected
        if MARKER in content:
            stats["already_injected"] += 1
            return
        
        # Find </body> tag (case-insensitive)
        body_pattern = re.compile(r'</body>', re.IGNORECASE)
        match = body_pattern.search(content)
        
        if not match:
            stats["skipped_no_body"] += 1
            return
        
        # Insert widget tag before </body>
        insert_pos = match.start()
        new_content = content[:insert_pos] + WIDGET_TAG + "\n" + content[insert_pos:]
        
        # Write back with same encoding
        with open(filepath, "w", encoding="utf-8") as f:
            f.write(new_content)
        
        stats["injected"] += 1
        
    except Exception as e:
        stats["errors"] += 1
        print(f"  ERROR: {filepath}: {e}")

def main():
    print(f"ANRANST Chat Widget Injector")
    print(f"Root: {SITE_ROOT}")
    print(f"Server: {CHAT_SERVER_URL}")
    print(f"Site ID: {SITE_ID}")
    print(f"Widget tag: {WIDGET_TAG}")
    print()
    
    # Find all HTML files
    html_files = []
    for root, dirs, files in os.walk(SITE_ROOT):
        # Skip chat-system directory
        if "chat-system" in root:
            continue
        for f in files:
            if f.endswith((".html", ".htm")):
                html_files.append(os.path.join(root, f))
    
    print(f"Found {len(html_files)} HTML files")
    print()
    
    # Process each file
    for i, filepath in enumerate(html_files):
        if i % 500 == 0 and i > 0:
            print(f"  Processed {i}/{len(html_files)}...")
        inject_widget(filepath)
    
    # Summary
    print()
    print("=" * 50)
    print("INJECTION SUMMARY")
    print("=" * 50)
    print(f"Total HTML files found: {stats['total_html']}")
    print(f"Already had widget:     {stats['already_injected']}")
    print(f"Newly injected:         {stats['injected']}")
    print(f"Skipped (no </body>):   {stats['skipped_no_body']}")
    print(f"Errors:                 {stats['errors']}")
    print()

if __name__ == "__main__":
    main()
