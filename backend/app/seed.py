"""Database bootstrap: tables, first admin, sample catalog and optional demo data."""
import random
import secrets
from datetime import timedelta
from decimal import Decimal

from flask import current_app

from .extensions import db
from .models import (Category, Order, OrderEvent, OrderItem, Product, ProductPhoto, Review, SeedMarker, User, utcnow)
from .utils import hash_password, money, slugify

UNSPLASH = "https://images.unsplash.com/photo-{}?auto=format&fit=crop&w=900&q=80"

CATEGORIES = [
    ("Electronics", "Phones, TVs and everyday gadgets"),
    ("Computers", "Laptops and computer peripherals"),
    ("Audio", "Headphones and speakers"),
    ("Accessories", "Bags, chargers and everyday carry"),
    ("Watches", "Classic and smart timepieces"),
    ("Furniture", "Office and home furniture"),
    ("Home & Living", "Lighting and home essentials"),
    ("Fitness", "Trackers and training gear"),
    ("Mobile & Tablets", "Smartphones, tablets and mobile accessories"),
    ("Gaming", "Gaming computers, consoles and accessories"),
    ("Cameras & Photography", "Digital cameras, lenses and creator equipment"),
    ("Networking", "Routers, Wi-Fi systems and network accessories"),
    ("Storage & Drives", "Solid-state drives, memory cards and backups"),
    ("Smart Home", "Connected home devices, sensors and lighting"),
]

# name, category, price, compare_at, stock, featured, image, description
PRODUCTS = [
    ("Smartphone X1", "Electronics", "45999", "52999", 25, True, UNSPLASH.format("1511707171634-5f897ff02aa9"),
     "A modern smartphone with a fast processor, a 6.7-inch AMOLED display and a high-resolution triple camera. "
     "All-day battery with 33W fast charging and dual-SIM support."),
    ("Wireless Headphones", "Audio", "7499", None, 40, True, UNSPLASH.format("1546435770-a3e426bf472b"),
     "Over-ear Bluetooth headphones with active noise cancelling, 30 hours of playback and a foldable design "
     "built for work and travel."),
    ("Modern Office Chair", "Furniture", "11500", None, 15, False, UNSPLASH.format("1505693416388-ac5ce068fe85"),
     "Ergonomic mesh-back chair with adjustable lumbar support, armrests and seat height, designed for comfort "
     "during long working hours."),
    ("Gaming Laptop", "Computers", "129999", "142000", 12, True, UNSPLASH.format("1496181133206-80ce9b88a853"),
     "High-performance laptop with a 16-inch 165 Hz display, 16 GB RAM and a dedicated graphics card, suitable "
     "for gaming and content creation."),
    ("Classic Watch", "Watches", "16800", None, 18, False, UNSPLASH.format("1523170335258-f5ed11844a49"),
     "Premium stainless-steel wristwatch with a sleek dial, scratch-resistant glass and accurate quartz "
     "timekeeping."),
    ("Classic Leather Chronograph", "Watches", "13500", "15900", 18, True, UNSPLASH.format("1524805444758-089113d48a6d"),
     "A refined leather chronograph watch with a polished case and reliable quartz movement."),
    ("Smart TV", "Electronics", "38500", None, 18, False,
     "https://pictures-ethiopia.jijistatic.com/8521621_MTYwMC05ODctODg2MjA5MTY5Yg.webp",
     "Enjoy your favourite movies and online videos on a Smart TV. Access supported streaming apps, watch content "
     "on a larger screen and bring convenient entertainment to your living room or bedroom."),
    ("Mechanical Keyboard", "Computers", "4200", None, 30, False, None,
     "Compact mechanical keyboard with hot-swappable switches, white backlighting and a detachable USB-C cable."),
    ("Bluetooth Speaker", "Audio", "3150", "3900", 45, True, None,
     "Portable waterproof speaker with deep bass, 12 hours of playtime and a built-in microphone for calls."),
    ("Leather Laptop Backpack", "Accessories", "3800", None, 22, False, None,
     "Water-resistant backpack with a padded 15.6-inch laptop compartment, hidden pocket and USB charging port."),
    ("Standing Desk", "Furniture", "24900", None, 4, False, None,
     "Electric height-adjustable desk with a spacious bamboo top, memory presets and a quiet dual-motor frame."),
    ("Smart Fitness Band", "Fitness", "2650", None, 60, False, None,
     "Lightweight fitness tracker with heart-rate and sleep monitoring, 14-day battery life and 5 ATM water "
     "resistance."),
    ("LED Desk Lamp", "Home & Living", "1450", None, 0, False, None,
     "Dimmable LED desk lamp with three colour temperatures, a flexible arm and a wireless charging base."),
    ("Wireless Mouse", "Computers", "1200", None, 80, False, None,
     "Silent ergonomic wireless mouse with adjustable DPI, a 2.4 GHz receiver and up to 12 months of battery life."),
    ("USB-C Fast Charger 65W", "Accessories", "1850", None, 100, False, None,
     "Compact GaN charger with two USB-C ports and one USB-A port that powers a laptop, phone and tablet at once."),
    ("Portable Power Bank 20,000 mAh", "Electronics", "2300", None, 55, False, None,
     "High-capacity power bank with 22.5W fast charging and a digital battery display. Charges most phones 4 times."),
]

# Additional types expand the existing departments and add six useful tech categories.
# Prices are starter catalog examples in ETB and can be adjusted from the admin console.
EXTRA_PRODUCTS = [
    # Expand the original eight departments.
    ("Android Tablet 11-inch", "Electronics", "18900", "21500", 16, True, "Large 11-inch display tablet with a responsive processor, dual speakers and long-lasting battery for study and streaming."),
    ("4K Mini Projector", "Electronics", "24900", None, 8, False, "Compact 4K-compatible projector with HDMI and wireless casting support for home entertainment and presentations."),
    ("27-inch QHD Monitor", "Computers", "28900", "31900", 14, True, "Sharp QHD monitor with an adjustable stand, slim bezels and HDMI and DisplayPort connectivity for work or play."),
    ("Full HD USB Webcam", "Computers", "3650", None, 28, False, "Plug-and-play 1080p webcam with an integrated microphone and privacy cover for meetings and online classes."),
    ("True Wireless Earbuds", "Audio", "4200", "4950", 38, True, "Compact Bluetooth earbuds with a charging case, touch controls and clear audio for calls and everyday listening."),
    ("2.1 Channel Soundbar", "Audio", "12500", None, 12, False, "Space-saving soundbar with a wireless subwoofer, Bluetooth audio and optical input for a fuller TV experience."),
    ("7-in-1 USB-C Hub", "Accessories", "2850", None, 34, False, "Aluminium USB-C hub with HDMI, USB-A, SD card and pass-through charging ports for compatible laptops."),
    ("Padded Laptop Sleeve 15.6-inch", "Accessories", "1650", None, 42, False, "Protective padded sleeve with a soft lining, water-resistant outer fabric and a secure zip closure."),
    ("Stainless Steel Smartwatch", "Watches", "6900", "7900", 24, True, "Everyday smartwatch with activity tracking, phone notifications, multiple watch faces and a magnetic charging cable."),
    ("Minimalist Analog Watch", "Watches", "5800", None, 20, False, "Clean analog dial, comfortable stainless-steel strap and reliable quartz movement for daily wear."),
    ("Ergonomic Monitor Arm", "Furniture", "5200", None, 11, False, "Adjustable desk-mounted monitor arm with tilt and swivel movement to free up workspace and improve screen positioning."),
    ("Compact Office Desk", "Furniture", "14900", None, 7, False, "Sturdy compact work desk with a cable-management opening and a durable surface for a home office."),
    ("Smart LED Bulb 3-Pack", "Home & Living", "1750", None, 36, True, "Dimmable smart LED bulbs with app control, scheduling and adjustable white tones for compatible home networks."),
    ("USB-C Rechargeable Desk Lamp", "Home & Living", "2350", None, 18, False, "Portable LED desk lamp with adjustable brightness, flexible positioning and USB-C rechargeable battery."),
    ("Smart Body Composition Scale", "Fitness", "3200", None, 26, False, "Bluetooth body scale with a clear display and companion-app tracking for everyday fitness routines."),
    ("Adjustable Dumbbell Set", "Fitness", "7800", "9200", 9, True, "Space-saving adjustable dumbbells with secure weight locks for versatile home strength workouts."),

    # Mobile devices and tablets.
    ("5G Smartphone Pro", "Mobile & Tablets", "64900", "71900", 15, True, "5G smartphone with a high-refresh AMOLED screen, multi-camera system, fast charging and generous storage."),
    ("Rugged Android Phone", "Mobile & Tablets", "32900", None, 10, False, "Durable Android phone with a reinforced shell, all-day battery and a bright display for work on the move."),
    ("10-inch Wi-Fi Tablet", "Mobile & Tablets", "15400", "17900", 18, True, "Portable Wi-Fi tablet with a vivid 10-inch screen, stereo speakers and a lightweight design for reading and video."),
    ("Universal Tablet Keyboard Case", "Mobile & Tablets", "3900", None, 22, False, "Folio tablet case with a detachable Bluetooth keyboard and adjustable viewing positions for compatible devices."),

    # Gaming.
    ("Wireless Gaming Controller", "Gaming", "3900", None, 30, True, "Wireless game controller with dual vibration, responsive triggers and USB-C charging for compatible devices."),
    ("Gaming Headset with Microphone", "Gaming", "5450", "6200", 19, True, "Over-ear gaming headset with a noise-reducing microphone, cushioned earcups and cross-platform connectivity."),
    ("RGB Gaming Mouse Pad", "Gaming", "2100", None, 25, False, "Extended micro-textured mouse pad with stitched edges and switchable RGB lighting for a cleaner gaming setup."),
    ("Console Cooling Stand", "Gaming", "3250", None, 13, False, "Ventilated console stand with dual controller charging docks and organized headset storage."),

    # Cameras and creator equipment.
    ("Mirrorless Camera Body", "Cameras & Photography", "84900", "92900", 6, True, "Compact mirrorless camera body with a high-resolution sensor, interchangeable lens mount and 4K video recording."),
    ("50mm Prime Camera Lens", "Cameras & Photography", "24500", None, 5, False, "Bright 50mm prime lens for compatible camera mounts, suited to portraits and low-light photography."),
    ("Compact Action Camera", "Cameras & Photography", "19800", "22500", 9, True, "Pocket-sized action camera with image stabilization, waterproof housing and wide-angle video capture."),
    ("Adjustable Camera Tripod", "Cameras & Photography", "4850", None, 14, False, "Lightweight adjustable tripod with a quick-release plate and a standard mount for cameras and creator gear."),

    # Networking and connectivity.
    ("Dual-Band Wi-Fi 6 Router", "Networking", "8900", "10200", 17, True, "Wi-Fi 6 router with dual-band coverage, gigabit ports and a simple setup app for busy home networks."),
    ("Whole-Home Mesh Wi-Fi 2-Pack", "Networking", "15900", None, 8, False, "Two-node mesh Wi-Fi kit designed to extend reliable wireless coverage across a home or small office."),
    ("8-Port Gigabit Ethernet Switch", "Networking", "3450", None, 20, False, "Unmanaged eight-port gigabit switch with a fanless metal case for connecting wired devices."),
    ("USB Wi-Fi 6 Adapter", "Networking", "1750", None, 27, False, "Compact dual-band USB Wi-Fi adapter with a foldable antenna for compatible desktop and laptop computers."),

    # Storage and backup devices.
    ("1TB Portable SSD", "Storage & Drives", "11900", "13900", 16, True, "Pocket-sized 1TB solid-state drive with USB-C connectivity for fast everyday file transfers and backups."),
    ("2TB External Hard Drive", "Storage & Drives", "8500", None, 13, False, "Portable 2TB external hard drive with USB connectivity for storing photos, documents and media libraries."),
    ("512GB NVMe SSD", "Storage & Drives", "6200", None, 18, True, "512GB NVMe solid-state drive for compatible computers, offering responsive boot times and quick file access."),
    ("128GB microSD Card", "Storage & Drives", "1250", None, 40, False, "128GB microSD card for compatible phones, cameras and tablets, supplied with a full-size SD adapter."),

    # Smart-home devices.
    ("Smart Wi-Fi Plug 2-Pack", "Smart Home", "1850", None, 32, True, "Two app-controlled smart plugs with scheduling and remote power control for compatible home Wi-Fi networks."),
    ("Indoor Security Camera", "Smart Home", "3950", "4600", 15, True, "Indoor Wi-Fi camera with two-way audio, motion alerts and night vision for everyday home monitoring."),
    ("Smart Door Sensor Kit", "Smart Home", "2250", None, 19, False, "Wireless door and window sensors with app notifications for a simple smart-home entry alert setup."),
    ("RGB Smart Light Strip 5m", "Smart Home", "2450", None, 21, False, "Five-metre app-controlled RGB LED strip with dimming and preset scenes for desks and living spaces."),
]

# Each category rotates through a relevant pool of locally bundled photos. Every new
# catalog entry gets its own cover and multiple alternate views, all served offline.
EXTRA_PHOTO_POOLS = {
    "Electronics": ["1511707171634-5f897ff02aa9", "1512499617640-c74ae3a79d37", "1593359677879-a4bb92f829d1", "1609091839311-d5365f9ff1c5", "1558494949-ef010cbdcc31"],
    "Computers": ["1496181133206-80ce9b88a853", "1498049794561-7780e7231661", "1525547719571-a2d4ac8945e2", "1527443224154-c4a3942d3acf", "1587829741301-dc798b83add3"],
    "Audio": ["1546435770-a3e426bf472b", "1505740420928-5e560c06d30e", "1583394838336-acd977736f90", "1608043152269-423dbba4e7e1", "1589003077984-894e133dabab"],
    "Accessories": ["1553062407-98eeb64c6a62", "1622560480654-d96214fdc887", "1583863788434-e58a36330cf0", "1512499617640-c74ae3a79d37"],
    "Watches": ["1523170335258-f5ed11844a49", "1524805444758-089113d48a6d", "1523275335684-37898b6baf30", "1592750475338-74b7b21085ab", "1508685096489-7aacd43bd3b1"],
    "Furniture": ["1503602642458-232111445657", "1505693416388-ac5ce068fe85", "1497366754035-f200968a6e72", "1519389950473-47ba0277781c"],
    "Home & Living": ["1507473885765-e6ed057f782c", "1494438639946-1ebd1d20bf85", "1558089687-f282ffcbc126", "1558618666-fcd25c85cd64"],
    "Fitness": ["1575311373937-040b8e1fd5b6", "1544117519-31a4b719223d", "1557935728-e6d1eaabe558", "1558618666-fcd25c85cd64"],
    "Mobile & Tablets": ["1511707171634-5f897ff02aa9", "1512499617640-c74ae3a79d37", "1558494949-ef010cbdcc31", "1525547719571-a2d4ac8945e2", "1541807084-5c52b6b3adef"],
    "Gaming": ["1550745165-9bc0b252726f", "1587202372775-e229f172b9d7", "1587831990711-23ca6441447b", "1541140532154-b024d705b90a", "1527443224154-c4a3942d3acf"],
    "Cameras & Photography": ["1516035069371-29a1b244cc32", "1502982720700-bfff97f2ecac", "1516726817505-f5ed825624d8", "1484704849700-f032a568e944", "1526738549149-8e07eca6c147"],
    "Networking": ["1544197150-b99a580bb7a8", "1606904825846-647eb07f5be2", "1562976540-1502c2145186", "1614064641938-3bbee52942c7", "1558494949-ef010cbdcc31"],
    "Storage & Drives": ["1518770660439-4636190af475", "1612198188060-c7c2a3b66eae", "1558494949-ef010cbdcc31", "1498049794561-7780e7231661", "1526738549149-8e07eca6c147"],
    "Smart Home": ["1558089687-f282ffcbc126", "1558618666-fcd25c85cd64", "1558008258-3256797b43f3", "1507473885765-e6ed057f782c", "1593359677879-a4bb92f829d1"],
}

# Local, bundled catalog photos keep the starter catalog attractive even offline.
# Each product gets a cover plus alternate views; admin-managed galleries are preserved.
PRODUCT_GALLERIES = {
    "Smartphone X1": ["1511707171634-5f897ff02aa9", "1512499617640-c74ae3a79d37", "1511707171634-5f897ff02aa9"],
    "Wireless Headphones": ["1546435770-a3e426bf472b", "1505740420928-5e560c06d30e", "1583394838336-acd977736f90"],
    "Modern Office Chair": ["1503602642458-232111445657", "1505693416388-ac5ce068fe85", "1497366754035-f200968a6e72"],
    "Gaming Laptop": ["1496181133206-80ce9b88a853", "1517336714731-489689fd1ca8", "1511707171634-5f897ff02aa9"],
    "Classic Watch": ["1523170335258-f5ed11844a49", "1524805444758-089113d48a6d", "1523275335684-37898b6baf30"],
    "Classic Leather Chronograph": ["1524805444758-089113d48a6d", "1523170335258-f5ed11844a49", "1523275335684-37898b6baf30"],
    "Smart TV": ["1593359677879-a4bb92f829d1", "1574717024653-61fd2cf4d44d", "1517336714731-489689fd1ca8"],
    "Mechanical Keyboard": ["1511467687858-23d96c32e4ae", "1587829741301-dc798b83add3", "1527443224154-c4a3942d3acf"],
    "Bluetooth Speaker": ["1608043152269-423dbba4e7e1", "1589003077984-894e133dabab", "1546435770-a3e426bf472b"],
    "Leather Laptop Backpack": ["1553062407-98eeb64c6a62", "1622560480654-d96214fdc887", "1553062407-98eeb64c6a62"],
    "Standing Desk": ["1497366754035-f200968a6e72", "1505693416388-ac5ce068fe85", "1503602642458-232111445657"],
    "Smart Fitness Band": ["1575311373937-040b8e1fd5b6", "1544117519-31a4b719223d", "1557935728-e6d1eaabe558"],
    "LED Desk Lamp": ["1507473885765-e6ed057f782c", "1494438639946-1ebd1d20bf85", "1503602642458-232111445657"],
    "Wireless Mouse": ["1527814050087-3793815479db", "1527443224154-c4a3942d3acf", "1511467687858-23d96c32e4ae"],
    "USB-C Fast Charger 65W": ["1583863788434-e58a36330cf0", "1583394838336-acd977736f90", "1512499617640-c74ae3a79d37"],
    "Portable Power Bank 20,000 mAh": ["1609091839311-d5365f9ff1c5", "1583863788434-e58a36330cf0", "1512499617640-c74ae3a79d37"],
}

_photo_set_indexes = {}
for _name, _category, *_details in EXTRA_PRODUCTS:
    _pool = EXTRA_PHOTO_POOLS[_category]
    _offset = (_photo_set_indexes.get(_category, 0) * 2) % len(_pool)
    PRODUCT_GALLERIES[_name] = [_pool[(_offset + view) % len(_pool)] for view in range(min(3, len(_pool)))]
    _photo_set_indexes[_category] = _photo_set_indexes.get(_category, 0) + 1


def ensure_product_galleries() -> None:
    """Backfill bundled galleries once, without restoring photos removed by an administrator."""
    marker_key = "starter_galleries_v1"
    if db.session.get(SeedMarker, marker_key):
        return

    for product in Product.query.all():
        assets = PRODUCT_GALLERIES.get(product.name)
        if not assets:
            continue
        urls = [f"/products/{asset}.webp" for asset in assets]
        if not product.image:
            product.image = urls[0]
        if not product.photos:
            gallery_urls = list(dict.fromkeys(url for url in urls if url != product.image))
            product.photos.extend(ProductPhoto(url=url, position=index) for index, url in enumerate(gallery_urls))
    db.session.add(SeedMarker(key=marker_key, version="1"))
    db.session.commit()

DEMO_PASSWORD = "Demo@12345"
DEMO_CUSTOMERS = [
    ("Demo Customer", "demo@etechstar.com", "+251 911 000 001", "Bole Road, House 24", "Addis Ababa"),
    ("Selam Tesfaye", "selam@example.com", "+251 911 000 002", "Kazanchis, Block 3", "Addis Ababa"),
    ("Dawit Bekele", "dawit@example.com", "+251 911 000 003", "Piassa Street 12", "Bahir Dar"),
    ("Hana Alemu", "hana@example.com", "+251 911 000 004", "Hawassa Main Road", "Hawassa"),
    ("Yonas Girma", "yonas@example.com", "+251 911 000 005", "Mexico Square, Floor 2", "Adama"),
]
# customer index, product name, rating, title, comment
DEMO_REVIEWS = [
    (0, "Smartphone X1", 5, "Excellent phone", "Fast, great camera and the battery easily lasts a full day."),
    (1, "Smartphone X1", 4, "Very good value", "Smooth performance. The charger could be a bit faster."),
    (2, "Wireless Headphones", 5, "Superb noise cancelling", "Perfect for the office and long trips."),
    (3, "Wireless Headphones", 4, "Comfortable", "Sound quality is great and they are comfortable for hours."),
    (0, "Gaming Laptop", 5, "Powerful machine", "Runs every game I tried on high settings and stays quiet."),
    (4, "Gaming Laptop", 4, "Great performance", "Excellent screen. Gets warm under heavy load."),
    (1, "Classic Leather Chronograph", 5, "Elegant", "Looks far more expensive than it is. Delivery was quick."),
    (2, "Modern Office Chair", 4, "Back pain gone", "Very supportive after the first week of use."),
    (3, "Bluetooth Speaker", 5, "Loud and clear", "Surprising bass for the size. Survived a rainy picnic."),
    (4, "Mechanical Keyboard", 5, "Great typing feel", "Solid build and the switches feel fantastic."),
    (0, "Smart Fitness Band", 4, "Does the job", "Accurate step counting and the battery really lasts two weeks."),
]
# customer index, days ago, final status, payment method, [(product, qty)]
DEMO_ORDERS = [
    (0, 27, "delivered", "chapa", [("Wireless Headphones", 1)]),
    (1, 25, "delivered", "cod", [("Smartphone X1", 1), ("USB-C Fast Charger 65W", 1)]),
    (2, 23, "delivered", "bank", [("Modern Office Chair", 2)]),
    (3, 21, "delivered", "cod", [("Bluetooth Speaker", 1), ("Wireless Mouse", 1)]),
    (4, 19, "cancelled", "cod", [("Gaming Laptop", 1)]),
    (0, 17, "delivered", "chapa", [("Gaming Laptop", 1)]),
    (1, 15, "delivered", "cod", [("Classic Leather Chronograph", 1)]),
    (3, 13, "shipped", "chapa", [("Smart TV", 1)]),
    (2, 11, "delivered", "cod", [("Mechanical Keyboard", 1), ("Wireless Mouse", 1)]),
    (4, 9, "processing", "bank", [("Standing Desk", 1)]),
    (0, 8, "delivered", "chapa", [("Smart Fitness Band", 2)]),
    (1, 6, "approved", "chapa", [("Portable Power Bank 20,000 mAh", 2), ("Leather Laptop Backpack", 1)]),
    (2, 5, "shipped", "cod", [("Classic Watch", 1)]),
    (3, 4, "pending", "cod", [("Bluetooth Speaker", 2)]),
    (4, 3, "approved", "chapa", [("Smartphone X1", 1)]),
    (0, 2, "pending", "bank", [("Wireless Headphones", 1), ("USB-C Fast Charger 65W", 2)]),
    (1, 1, "pending", "cod", [("Mechanical Keyboard", 1)]),
    (3, 0, "pending", "chapa", [("Smart Fitness Band", 1)]),
]
FLOW = ["pending", "approved", "processing", "shipped", "delivered"]
STEP_NOTES = {
    "approved": "Order approved", "processing": "Order is being prepared",
    "shipped": "Order handed to the courier", "delivered": "Order delivered",
}


def setup_database() -> None:
    config = current_app.config
    db.create_all()
    ensure_admin()
    if config["SEED_SAMPLE_DATA"]:
        seed_catalog(include_expanded=not config.get("TESTING", False))
    ensure_product_galleries()
    if config["SEED_SAMPLE_DATA"] and config["SEED_DEMO_DATA"]:
        seed_demo()


def ensure_admin() -> None:
    if User.query.filter_by(role="admin").first():
        return
    config = current_app.config
    if User.query.filter_by(email=config["ADMIN_EMAIL"]).first():
        return
    db.session.add(User(name=config["ADMIN_NAME"], email=config["ADMIN_EMAIL"], role="admin",
                        password_hash=hash_password(config["ADMIN_PASSWORD"])))
    db.session.commit()
    current_app.logger.info("Created first administrator %s", config["ADMIN_EMAIL"])


def seed_catalog(include_expanded: bool = True) -> bool:
    """Seed the starter catalog once; add the expanded store catalog to existing databases."""
    marker_key = "expanded_catalog_v1"
    if include_expanded and db.session.get(SeedMarker, marker_key):
        return False

    changed = False
    had_products = Product.query.count() > 0
    categories = {}
    category_specs = CATEGORIES if include_expanded else CATEGORIES[:8]
    for name, description in category_specs:
        slug = slugify(name)
        category = Category.query.filter_by(slug=slug).first()
        if category is None:
            category = Category(name=name, slug=slug, description=description)
            db.session.add(category)
            changed = True
        categories[name] = category
    db.session.flush()

    existing_names = {name.casefold() for (name,) in db.session.query(Product.name).all()}
    if not had_products:
        for name, category, price, compare, stock, featured, image, description in PRODUCTS:
            if name.casefold() in existing_names:
                continue
            db.session.add(Product(
                name=name, description=description, price=Decimal(price),
                compare_at_price=Decimal(compare) if compare else None,
                category_id=categories[category].id, stock=stock, image=image, is_featured=featured,
            ))
            existing_names.add(name.casefold())
            changed = True

    if include_expanded:
        for name, category, price, compare, stock, featured, description in EXTRA_PRODUCTS:
            if name.casefold() in existing_names:
                continue
            gallery = PRODUCT_GALLERIES[name]
            db.session.add(Product(
                name=name, description=description, price=Decimal(price),
                compare_at_price=Decimal(compare) if compare else None,
                category_id=categories[category].id, stock=stock,
                image=f"/products/{gallery[0]}.webp", is_featured=featured,
            ))
            existing_names.add(name.casefold())
            changed = True

        db.session.add(SeedMarker(key=marker_key, version="1"))
        changed = True

    db.session.commit()
    return changed


def seed_demo() -> bool:
    if User.query.filter_by(email=DEMO_CUSTOMERS[0][1]).first() or not Product.query.count():
        return False
    rng = random.Random(7)
    customers = []
    for index, (name, email, phone, _address, _city) in enumerate(DEMO_CUSTOMERS):
        password = DEMO_PASSWORD if index == 0 else secrets.token_urlsafe(16)
        user = User(name=name, email=email, phone=phone, password_hash=hash_password(password))
        user.created_at = utcnow() - timedelta(days=40 - index * 6)
        db.session.add(user)
        customers.append(user)
    db.session.flush()
    products = {p.name: p for p in Product.query.all()}

    for index, product_name, rating, title, comment in DEMO_REVIEWS:
        product = products[product_name]
        db.session.add(Review(product_id=product.id, user_id=customers[index].id, rating=rating,
                              title=title, comment=comment, verified_purchase=index % 2 == 0))
    db.session.flush()
    for product in products.values():
        rows = [r.rating for r in Review.query.filter_by(product_id=product.id)]
        if rows:
            product.rating_count = len(rows)
            product.rating_avg = round(sum(rows) / len(rows), 2)

    config = current_app.config
    for number, (index, days_ago, final, method, lines) in enumerate(DEMO_ORDERS):
        user = customers[index]
        _, _, phone, address, city = DEMO_CUSTOMERS[index]
        created = utcnow() - timedelta(days=days_ago, hours=rng.randint(0, 9), minutes=rng.randint(0, 59))
        order = Order(user_id=user.id, payment_method=method, payment_status="unpaid", status=final,
                      shipping_name=user.name, shipping_email=user.email, shipping_phone=phone,
                      shipping_address=address, shipping_city=city, created_at=created, updated_at=created)
        subtotal = Decimal("0")
        for product_name, quantity in lines:
            product = products[product_name]
            order.items.append(OrderItem(product_id=product.id, product_name=product.name,
                                         product_image=product.image, unit_price=product.price,
                                         quantity=quantity))
            subtotal += product.price * quantity
            if final == "cancelled":
                order.stock_released = True
            else:
                product.stock = max(0, product.stock - quantity)
        order.subtotal = money(subtotal)
        order.shipping_fee = Decimal("0.00") if subtotal >= config["FREE_SHIPPING_THRESHOLD"] else money(config["SHIPPING_FEE"])
        order.total = order.subtotal + order.shipping_fee
        db.session.add(order)
        db.session.flush()
        order.order_number = f"ES-{created:%y%m%d}-{order.id:05d}"
        if method == "chapa":
            order.tx_ref = f"ESO{order.id}-{secrets.token_hex(6)}"

        order.events.append(OrderEvent(status="pending", note="Order placed", created_at=created))
        if final == "cancelled":
            order.events.append(OrderEvent(status="cancelled", note="Cancelled by customer",
                                           created_at=created + timedelta(hours=3)))
        else:
            for step, status in enumerate(FLOW[1:FLOW.index(final) + 1] if final != "pending" else [], start=1):
                moment = created + timedelta(hours=6 * step)
                order.events.append(OrderEvent(status=status, note=STEP_NOTES[status], created_at=moment))
                order.updated_at = moment
        if method == "chapa" and final in {"approved", "processing", "shipped", "delivered"} or \
                method == "bank" and final in {"processing", "shipped", "delivered"} or \
                method == "cod" and final == "delivered":
            order.payment_status = "paid"
            order.paid_at = order.updated_at if method != "chapa" else created + timedelta(minutes=10)
    db.session.commit()
    return True
