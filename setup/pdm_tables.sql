-- PowerDesigner PDM DDL for MySQL 5.0 / 8.0

CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) DEFAULT 'CUSTOMER',
    is_active TINYINT DEFAULT 1,
    created_at DATETIME
);

CREATE TABLE customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    id_card VARCHAR(20),
    email VARCHAR(100),
    address VARCHAR(255),
    notes TEXT,
    created_at DATETIME,
    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    description VARCHAR(255)
);

CREATE TABLE brands (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) NOT NULL
);

CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    category_id INT NOT NULL,
    brand_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    slug VARCHAR(150) NOT NULL,
    daily_rate DECIMAL(12,0) NOT NULL,
    deposit_amount DECIMAL(12,0) NOT NULL,
    standard_accessories TEXT,
    description TEXT,
    image_url VARCHAR(255),
    created_at DATETIME,
    CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id),
    CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id)
);

CREATE TABLE assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    product_id INT NOT NULL,
    asset_code VARCHAR(50) NOT NULL,
    serial_number VARCHAR(100),
    condition_note VARCHAR(255),
    status VARCHAR(20) DEFAULT 'ACTIVE',
    created_at DATETIME,
    CONSTRAINT fk_assets_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_code VARCHAR(50) NOT NULL,
    customer_id INT NOT NULL,
    start_at DATETIME NOT NULL,
    end_at DATETIME NOT NULL,
    status VARCHAR(20) DEFAULT 'PENDING',
    total_rental_fee DECIMAL(12,0) DEFAULT 0,
    total_deposit_fee DECIMAL(12,0) DEFAULT 0,
    total_late_fee DECIMAL(12,0) DEFAULT 0,
    total_damage_fee DECIMAL(12,0) DEFAULT 0,
    notes TEXT,
    created_at DATETIME,
    CONSTRAINT fk_bookings_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE booking_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT DEFAULT 1,
    unit_rate DECIMAL(12,0) NOT NULL,
    unit_deposit DECIMAL(12,0) NOT NULL,
    line_total DECIMAL(12,0) NOT NULL,
    CONSTRAINT fk_items_booking FOREIGN KEY (booking_id) REFERENCES bookings(id),
    CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE rental_allocations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_item_id INT NOT NULL,
    asset_id INT NOT NULL,
    handed_over_at DATETIME,
    returned_at DATETIME,
    allocation_status VARCHAR(20) DEFAULT 'RESERVED',
    CONSTRAINT fk_allocations_item FOREIGN KEY (booking_item_id) REFERENCES booking_items(id),
    CONSTRAINT fk_allocations_asset FOREIGN KEY (asset_id) REFERENCES assets(id)
);

CREATE TABLE inspections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    allocation_id INT NOT NULL,
    inspection_type VARCHAR(20) NOT NULL,
    inspector_id INT,
    checklist_result TEXT,
    condition_notes TEXT,
    damage_fee_proposed DECIMAL(12,0) DEFAULT 0,
    inspected_at DATETIME,
    CONSTRAINT fk_inspections_allocation FOREIGN KEY (allocation_id) REFERENCES rental_allocations(id),
    CONSTRAINT fk_inspections_user FOREIGN KEY (inspector_id) REFERENCES users(id)
);

CREATE TABLE payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    payment_type VARCHAR(30) NOT NULL,
    amount DECIMAL(12,0) NOT NULL,
    payment_method VARCHAR(20) DEFAULT 'CASH',
    reference_code VARCHAR(100),
    note VARCHAR(255),
    created_at DATETIME,
    CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
);
