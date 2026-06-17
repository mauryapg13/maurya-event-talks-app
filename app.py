from flask import Flask, render_template, jsonify, request
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import time

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for release notes
cache = {
    "data": None,
    "last_fetched": 0
}

def parse_release_notes():
    """Fetches and parses the BigQuery release notes XML feed."""
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
    }
    response = requests.get(FEED_URL, headers=headers, timeout=15)
    response.raise_for_status()
    
    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    feed_title = root.find('atom:title', ns)
    feed_title_text = feed_title.text if feed_title is not None else "BigQuery Release Notes"
    
    feed_updated = root.find('atom:updated', ns)
    feed_updated_text = feed_updated.text if feed_updated is not None else ""
    
    entries = []
    
    for entry_node in root.findall('atom:entry', ns):
        title = entry_node.find('atom:title', ns)
        date_str = title.text if title is not None else "Unknown Date"
        
        updated = entry_node.find('atom:updated', ns)
        updated_str = updated.text if updated is not None else ""
        
        link_elem = entry_node.find('atom:link', ns)
        link = link_elem.attrib.get('href') if link_elem is not None else ""
        
        content_elem = entry_node.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Parse content HTML into individual update items
        soup = BeautifulSoup(content_html, 'html.parser')
        updates = []
        
        current_type = "Update"  # Default type
        current_elems = []
        
        # Traverse elements to group by H3 tags
        for child in soup.contents:
            if child.name == 'h3':
                # If we have collected elements for a previous block, save it
                if current_elems:
                    html_str = "".join(str(e) for e in current_elems).strip()
                    # Clean up text content for plain text (e.g. for tweets)
                    text_str = BeautifulSoup(html_str, 'html.parser').get_text(separator=" ").strip()
                    updates.append({
                        "type": current_type,
                        "html_content": html_str,
                        "text_content": text_str
                    })
                    current_elems = []
                current_type = child.get_text().strip()
            elif child.name is not None or str(child).strip():
                # Only add if it's a valid HTML node or non-empty text
                current_elems.append(child)
                
        # Append the final block
        if current_elems:
            html_str = "".join(str(e) for e in current_elems).strip()
            text_str = BeautifulSoup(html_str, 'html.parser').get_text(separator=" ").strip()
            updates.append({
                "type": current_type,
                "html_content": html_str,
                "text_content": text_str
            })
            
        # If no updates were parsed (empty description), add a placeholder
        if not updates and content_html.strip():
            updates.append({
                "type": "Update",
                "html_content": content_html,
                "text_content": BeautifulSoup(content_html, 'html.parser').get_text(separator=" ").strip()
            })
            
        entries.append({
            "date": date_str,
            "updated": updated_str,
            "link": link,
            "updates": updates
        })
        
    return {
        "title": feed_title_text,
        "updated": feed_updated_text,
        "entries": entries
    }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Cache for 10 minutes unless force refreshed or cache empty
    if force_refresh or not cache["data"] or (current_time - cache["last_fetched"] > 600):
        try:
            parsed_data = parse_release_notes()
            cache["data"] = parsed_data
            cache["last_fetched"] = current_time
            return jsonify({
                "status": "success",
                "source": "network",
                "data": parsed_data
            })
        except Exception as e:
            # If network fetch fails but we have cached data, fall back to cache
            if cache["data"]:
                return jsonify({
                    "status": "warning",
                    "message": f"Failed to refresh feed ({str(e)}). Displaying cached data.",
                    "source": "cache",
                    "data": cache["data"]
                })
            return jsonify({
                "status": "error",
                "message": f"Failed to retrieve release notes: {str(e)}"
            }), 500
            
    return jsonify({
        "status": "success",
        "source": "cache",
        "data": cache["data"]
    })

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8080, debug=True)
