# FayFashionSales — Complete Project Documentation

## 1. Project Overview

**FayFashionSales** is a local sales and profit record book (point-of-sale ledger) designed specifically for the **FayFashionCart** fashion business. It allows the business owner to record daily sales, track profits, manage customer balances, and monitor capital contributions — all while syncing with the live FayFashionCart product catalogue.

### What problem does it solve?
Small fashion businesses often struggle to:
- Keep accurate records of daily sales and profits
- Track which customers owe money (outstanding balances)
- Know which products are selling and at what margin
- Manage capital contributions toward business goals

FayFashionSales solves all of these by providing a simple, web-based record book that connects to the live product catalogue, auto-fills prices, calculates profits automatically, and stores everything securely in the cloud.

---

## 2. Key Features

### Product Search & Pricing
- **Searchable product dropdown** — search the live FayFashionCart catalogue (`http://fayfashioncart.com.ng/products.json`) by product name or variant
- **Product thumbnails** — see product images from the live catalogue when selecting items
- **Variant-aware pricing** — if a product has size/colour options, the app shows the correct variant price
- **Auto price fill** — website price and supplier/source price are automatically filled from the catalogue
- **Editable prices** — both website price and actual cost can be overridden when giving a customer a discount

### Sales Recording
- **Quantity support** — record multiple units of the same product in one sale
- **Auto calculations** — total price, total cost, amount paid, balance due, and profit are calculated automatically
- **Profit formula** — `Profit = Amount Paid − Actual Cost`
- **Balance formula** — `Balance Due = max(0, Website Price × Quantity − Amount Paid)`

### Customer Management
- **Customer name tracking** — when a balance is greater than zero (unpaid or partially paid), the customer's name is saved with the record
- **Payment status badges** — visual indicators showing Paid, Partial, or Unpaid status
- **Outstanding balance total** — see at a glance how much is owed across all customers

### Records & Reporting
- **Edit records** — modify product, date, payment details, or quantity on any saved sale
- **Delete records** — remove incorrect entries
- **Filtering** — filter sales by date range or by product
- **CSV export** — export all sales data to a spreadsheet-compatible CSV file

### Capital Tracking
- **Capital card** — each contribution received is recorded as a dated entry with source and optional note
- **₦100,000 goal tracker** — track weekly contributions (e.g., ₦10,000 weekly) toward a ₦100,000 capital goal
- **Business money formula** — `Business Money = Total Capital + All-Time Profit`
- Capital is stored separately and never mixed with sales profit

### Authentication & Security
- **Password-protected dashboard** — sign-in required to access the dashboard and API routes
- **Signed, httpOnly session cookie** — sessions last 12 hours and use secure cookie settings (`HttpOnly`, `SameSite=Lax`, `Secure`)
- **Sign out** — clears the session cookie

---

## 3. Pricing Rule (Markup Ladder)

The storefront stores supplier prices and adds a markup before display:

| Supplier/Base Price | Markup |
|---------------------|--------|
| Less than ₦1,000 | ₦300 |
| Less than ₦3,000 | ₦700 |
| Less than ₦5,000 | ₦1,000 |
| Less than ₦10,000 | ₦1,500 |
| Less than ₦20,000 | ₦2,000 |
| Less than ₦50,000 | ₦3,000 |
| ₦50,000 or more | ₦5,000 |

The record book uses this ladder to auto-fill per-item prices. You can override both prices when a customer gets a discount. Profit is always calculated as `amount paid − actual cost`.

---

## 4. Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite 6 |
| Styling | Tailwind CSS |
| Backend/API | Node.js serverless APIs (Vercel) |
| Database | Neon Postgres (cloud) / SQLite (local dev) |
| Session Management | Signed httpOnly cookies |
| Deployment | Vercel |

---

## 5. Getting Started

### Prerequisites
- Node.js installed
- npm (comes with Node.js)
- A Neon Postgres database (for production/cloud persistence)

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/IbnAbubakri/fayfashion-sales.git
cd fayfashion-sales

# 2. Install dependencies
npm install

# 3. Start the development servers
npm run dev
```

This starts two servers:
- **Frontend**: http://localhost:5174 (Vite dev server)
- **API server**: http://127.0.0.1:4174 (Node.js with SQLite for local dev)

### Production Deployment (Vercel)

1. Push the code to GitHub
2. Import the repository in Vercel
3. Add the following environment variables in Vercel:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Neon Postgres connection string |
| `ADMIN_USER` | Login username for the dashboard |
| `ADMIN_PASSWORD` | Login password for the dashboard |
| `SESSION_SECRET` | Long random string used to sign session cookies |

4. The first API request automatically creates the `sales` and `capital` tables in your Neon database.
5. Deploy!

---

## 6. Project Structure

```
fayfashion-sales/
├── api/                  # Vercel serverless API routes
│   └── (various route handlers for sales, capital, auth)
├── server/               # Local development server (SQLite)
│   └── index.js
├── shared/               # Shared code between frontend and backend
├── src/                  # React frontend source
│   ├── components/       # UI components
│   ├── pages/            # Page components
│   └── App.jsx           # Main app component
├── scripts/              # Utility scripts
│   └── check-pricing.js
├── index.html            # HTML entry point
├── package.json          # Dependencies and scripts
├── vite.config.js        # Vite configuration
├── vercel.json           # Vercel deployment config
└── README.md             # Project README
```

---

## 7. How to Use (Step-by-Step)

### Making a Sale
1. Open the dashboard and sign in
2. Search for a product in the dropdown (searches the live catalogue)
3. Select the product variant (if applicable)
4. Enter the quantity
5. Review the auto-filled website price and actual cost
6. Adjust prices if giving a discount
7. Enter the amount paid by the customer
8. The app automatically calculates: total price, total cost, balance due, and profit
9. If there's a balance due, enter the customer's name
10. Save the sale

### Tracking Capital
1. Go to the capital section
2. Enter the amount received, source, and optional note
3. The contribution is added to your running total toward the ₦100,000 goal
4. View your total business money (capital + profit)

### Managing Records
- **Edit**: Click on any sale record to modify product, date, payment, or quantity
- **Delete**: Remove incorrect records
- **Filter**: Use date or product filters to find specific sales
- **Export**: Download all sales as a CSV file for accounting

### Viewing Balances
- Check the outstanding balance total to see how much customers owe
- Filter by payment status (Paid, Partial, Unpaid) to focus on collections

---

## 8. Environment Variables

### For Local Development
Local development uses SQLite automatically — no database setup required.

### For Production (Vercel)
| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Neon Postgres connection string |
| `ADMIN_USER` | Yes | Dashboard login username |
| `ADMIN_PASSWORD` | Yes | Dashboard login password |
| `SESSION_SECRET` | Yes | Random string for signing session cookies |

---

## 9. Backup & Data Safety

- **Cloud persistence**: All sales and capital records are stored in Neon Postgres
- **Local backup**: Copy `data/sales.db` to back up all records (local SQLite)
- **CSV export**: Export sales data from the dashboard for external backup
- Sessions last 12 hours and are stored in secure cookies

---

## 10. Who Is This For?

- **FayFashionCart business owner** — daily sales recording and profit tracking
- **Small fashion retailers** — anyone needing a simple POS ledger
- **Businesses using Bumpa-style storefronts** — integrates with product catalogues

---

## 11. License

This project is private and intended for the FayFashionCart business.

---

## 12. Contact

**Abubakri Faaruq Adebowale**  
GitHub: [@IbnAbubakri](https://github.com/IbnAbubakri)  
Email: faruqsuzay@gmail.com
