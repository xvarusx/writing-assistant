#!/usr/bin/env python3
"""
Generate Local Writer Chrome extension icons.
Design: Minimal, professional icon representing AI-powered writing assistance.
Combines: document/writing + AI sparkles + local/privacy shield.
Primary color: Teal (#0B6E5B) from the design system.
"""

from PIL import Image, ImageDraw, ImageFont
import os

# Primary brand color from design tokens
PRIMARY = "#0B6E5B"
PRIMARY_RGB = (11, 110, 91)
WHITE = "#FFFFFF"
DARK_TEAL = "#054035"

def create_icon(size):
    """Create a single icon at the specified size."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Calculate proportional dimensions
    padding = max(2, size // 16)
    inner_size = size - 2 * padding
    center = size // 2
    
    # Background circle with primary color
    circle_radius = inner_size // 2 - max(1, size // 32)
    circle_bbox = [
        center - circle_radius,
        center - circle_radius,
        center + circle_radius,
        center + circle_radius,
    ]
    draw.ellipse(circle_bbox, fill=PRIMARY)
    
    # Inner white rounded square (document/paper shape)
    doc_padding = max(2, size // 8)
    doc_size = inner_size - 2 * doc_padding
    doc_radius = max(1, size // 16)
    doc_bbox = [
        center - doc_size // 2,
        center - doc_size // 2,
        center + doc_size // 2,
        center + doc_size // 2,
    ]
    draw.rounded_rectangle(doc_bbox, radius=doc_radius, fill=WHITE)
    
    # Text lines on the document (3-4 horizontal lines)
    line_count = 4 if size >= 48 else 3
    line_height = doc_size // (line_count + 1)
    line_width = int(doc_size * 0.6)
    line_thickness = max(1, size // 48)
    
    for i in range(line_count):
        y = center - (doc_size // 2) + (i + 1) * line_height
        x_start = center - line_width // 2
        x_end = center + line_width // 2
        # Vary line widths slightly for realism
        if i == line_count - 1:
            # Last line shorter
            x_end = center + line_width // 3
        draw.line(
            [(x_start, y), (x_end, y)],
            fill=PRIMARY_RGB,
            width=line_thickness
        )
    
    # AI Sparkles (two small stars) - top right of document
    if size >= 32:
        sparkle_size = max(2, size // 16)
        # First sparkle
        sx1 = center + doc_size // 2 - sparkle_size
        sy1 = center - doc_size // 2 + sparkle_size
        draw_star(draw, sx1, sy1, sparkle_size, WHITE)
        # Second sparkle (smaller)
        sx2 = center + doc_size // 2 - sparkle_size * 2
        sy2 = center - doc_size // 2 + sparkle_size * 2.5
        draw_star(draw, sx2, sy2, max(1, sparkle_size // 2), WHITE)
    
    # Privacy shield (small) - bottom left of circle
    if size >= 32:
        shield_size = max(3, size // 10)
        shield_x = center - circle_radius + shield_size // 2
        shield_y = center + circle_radius - shield_size * 1.5
        draw_shield(draw, shield_x, shield_y, shield_size, WHITE)
    
    return img

def draw_star(draw, cx, cy, size, color):
    """Draw a small 4-point star (sparkle)."""
    points = [
        (cx, cy - size),      # top
        (cx + size//2, cy),   # right
        (cx, cy + size),      # bottom
        (cx - size//2, cy),   # left
        (cx, cy - size//2),   # inner top
        (cx + size//4, cy),   # inner right
        (cx, cy + size//2),   # inner bottom
        (cx - size//4, cy),   # inner left
    ]
    # Draw as diamond/sparkle shape
    draw.polygon([
        (cx, cy - size),
        (cx + size//2, cy),
        (cx, cy + size),
        (cx - size//2, cy),
    ], fill=color)

def draw_shield(draw, cx, cy, size, color):
    """Draw a small shield shape."""
    # Shield shape: rounded top, pointed bottom
    path = [
        (cx, cy - size),                    # top center
        (cx + size//2, cy - size//3),       # top right
        (cx + size//2, cy + size//3),       # middle right
        (cx, cy + size),                    # bottom point
        (cx - size//2, cy + size//3),       # middle left
        (cx - size//2, cy - size//3),       # top left
    ]
    draw.polygon(path, fill=color, outline=None)

def main():
    output_dir = "/home/oussema/Work/tries/2026-11-24-chrome-extension/writing-assistant/extension/icons"
    os.makedirs(output_dir, exist_ok=True)
    
    sizes = [16, 32, 48, 128]
    
    for size in sizes:
        img = create_icon(size)
        output_path = os.path.join(output_dir, f"icon-{size}.png")
        img.save(output_path, "PNG", optimize=True)
        print(f"Generated {output_path} ({size}x{size})")
    
    print("\nAll icons generated successfully!")

if __name__ == "__main__":
    main()