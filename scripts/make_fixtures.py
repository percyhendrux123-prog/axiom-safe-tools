"""Make test photos with fake hidden details (a public landmark, made-up names).

Run: python3 scripts/make_fixtures.py   (needs Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw, PngImagePlugin

out = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
out.mkdir(parents=True, exist_ok=True)


def picture(w=320, h=240):
    im = Image.new("RGB", (w, h), (241, 237, 228))
    d = ImageDraw.Draw(im)
    d.rectangle([20, 20, w - 20, h - 20], outline=(18, 19, 22), width=6)
    d.text((40, 40), "TEST PHOTO", fill=(18, 19, 22))
    return im


def gps_exif(im, orientation=1):
    ex = im.getexif()
    ex[0x010F] = "TestCam"
    ex[0x0110] = "Model 9"
    ex[0x0112] = orientation
    ex[0x0132] = "2026:12:06 08:40:00"
    ex[0x013B] = "Jane Example"
    gps = ex.get_ifd(0x8825)
    # Public landmark, not anyone's home: Statue of Liberty, 40 deg 41' 21.12" N, 74 deg 2' 40.2" W
    gps[1] = "N"
    gps[2] = (40.0, 41.0, 21.12)
    gps[3] = "W"
    gps[4] = (74.0, 2.0, 40.2)
    exif_ifd = ex.get_ifd(0x8769)
    exif_ifd[0x9003] = "2026:12:06 08:40:00"
    exif_ifd[0xA431] = "SN-000123"
    return ex


im = picture()
im.save(out / "gps.jpg", "JPEG", quality=90, exif=gps_exif(im), comment=b"family trip")
im.save(out / "gps-rotated.jpg", "JPEG", quality=90, exif=gps_exif(im, orientation=6))
im.save(out / "clean.jpg", "JPEG", quality=90)

# Progressive JPEG with GPS plus a fake trailing second image (like phone gain maps)
im.save(out / "gps-progressive.jpg", "JPEG", quality=85, progressive=True, exif=gps_exif(im))
data = (out / "gps-progressive.jpg").read_bytes()
small = picture(80, 60)
from io import BytesIO
buf = BytesIO()
small.save(buf, "JPEG", exif=gps_exif(small))
(out / "gps-trailing.jpg").write_bytes(data + buf.getvalue())

info = PngImagePlugin.PngInfo()
info.add_text("Author", "Jane Example")
info.add_text("Comment", "123 Example St")
im.save(out / "gps.png", "PNG", pnginfo=info, exif=gps_exif(im))
print("fixtures in", out)

# A made-up porch scene for the preview: house number and a mailbox in view.
scene = Image.new("RGB", (1200, 900), (150, 160, 170))
d = ImageDraw.Draw(scene)
d.rectangle([0, 600, 1200, 900], fill=(95, 105, 90))           # lawn
d.rectangle([150, 180, 1050, 640], fill=(214, 205, 188))       # wall
d.polygon([(100, 200), (600, 40), (1100, 200)], fill=(70, 60, 55))  # roof
d.rectangle([520, 360, 680, 640], fill=(60, 45, 40))           # door
d.rectangle([220, 300, 420, 460], fill=(120, 150, 175))        # window
d.rectangle([780, 300, 980, 460], fill=(120, 150, 175))
d.rectangle([700, 380, 790, 430], fill=(30, 30, 30))           # number plate
try:
    from PIL import ImageFont
    f = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 40)
except Exception:
    f = None
d.text((708, 384), "1234", fill=(240, 240, 240), font=f)
d.rectangle([1080, 560, 1140, 600], fill=(40, 40, 45))         # mailbox
d.rectangle([1105, 600, 1115, 720], fill=(40, 40, 45))
scene.save(out / "demo-porch.jpg", "JPEG", quality=88, exif=gps_exif(scene))
print("demo scene written")
