def register_blueprints(app):
    from . import admin, auth, catalog, meta, orders, payments, wishlist

    for module in (meta, auth, catalog, wishlist, orders, payments, admin):
        app.register_blueprint(module.bp, url_prefix="/api")
