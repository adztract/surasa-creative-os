# Product Range & Packaging Design — Dynamic Project Template

## Purpose

A reusable project template in SURASA CREATIVE OS for product-range graphic design work. When the Head Designer chooses this project type, the project form reveals only the information relevant to the selected scope and deliverables.

This is a master project with linked product records and product-level deliverables. Do not create a separate unlinked project for every pack unless the work genuinely needs independent scheduling or approval.

## Recommended project type

**Product Range & Packaging Design**

Suggested subtypes:
- Product range catalogue / sales catalogue
- Packaging / label design or redesign
- Product launch creative campaign
- Product promotional graphics
- Product photography / mockup production
- Product information / data completion

## Project creation flow

1. Choose project type: Product Range & Packaging Design.
2. Choose scope: Entire range, category, selected products, or one product / pack variant.
3. Select products from the Product Library.
4. Choose deliverables.
5. Generate a dynamic brief form based on scope and deliverables.
6. Review missing or unverified product information.
7. Create a master project, product-level tasks and deliverables.
8. Track design, content verification, review, approval and final delivery.

## Dynamic form sections

### A. Project overview — always shown
- Project title
- Project subtype
- Project source: Management request / Self-initiated
- Objective and business purpose
- Target audience
- Project owner (default: Head Designer)
- Requestor / decision-maker (optional)
- Priority
- Start date and deadline
- Notes and reference files

### B. Product selection — always shown
- Scope: Full range / Category / Selected products / Single product
- Product category: Bottled Drinks / Frozen Foods / Chilled Desserts / Other
- Multi-select product and pack variants from Product Library
- Existing product / new product
- Brand: Surasa Lanka / Pearly Feeds / other
- Product data status: Complete / Needs information / Awaiting verification

A product with multiple pack sizes must be represented as one product family with separate pack variants. Example: Watalappam with 80 g, 200 g, 500 g, 1 kg, 2 kg and 4 kg pack variants.

### C. Product information — shown for every selected product
- Official product name
- Category and subcategory
- Flavour / variant
- Net weight or volume
- Pack count / pieces / sheets
- SKU or internal product code
- Short product description
- Approved product features / claims
- Preparation or serving instructions (if relevant)
- Intended audience / usage
- Product status: Existing / New / Discontinued / Under development

### D. Packaging and label information — shown only for packaging deliverables
- Packaging type and material
- Pack shape / structure
- Front and back pack photos
- Dieline / cutter guide
- Exact label width and height
- Bleed and safe area
- Label placement / wrap direction
- Cap / lid / tray / bottle details where relevant
- Existing artwork and previous version
- Required changes and constraints
- Print colour mode, resolution and export format

### E. Regulated / factual product content — shown for labels and product information deliverables
Each field must store a value, a verification state, a source/evidence reference and the person who confirmed it:
- Ingredients
- Allergen declaration
- Nutrition facts
- Net weight / volume
- Manufacturer legal name and address
- Customer care / contact details
- Barcode / GTIN
- MRP
- Batch / date coding area
- Manufacturing / expiry / best-before requirements
- Storage instructions
- Preparation instructions
- Required language(s)
- Approved claims / certifications

**Important:** Never generate or infer ingredients, nutrition, allergens, barcode, MRP, shelf life, legal manufacturer details or product claims from a marketing catalogue. Mark missing facts as "Needs verification" and request the approved pack artwork, specification sheet or authorized company source.

### F. Creative direction — shown for all visual deliverables
- Design objective
- Desired visual style / mood
- Brand guidelines and approved logo
- Brand colours and typography
- Reference designs
- Competitor references (optional)
- Product photography available?
- Pack photo available?
- AI-generated visual allowed? (yes/no; define restrictions)
- Non-negotiable brand / packaging constraints
- Copy and language requirements

### G. Deliverables — dynamic multi-select
Possible deliverables:
- Product catalogue / sales catalogue
- Product range overview / category sheet
- Packaging label front / back / full wrap
- Pack mockups / 3D renders
- Product hero images / lifestyle images
- Product posters / flyers
- Promotional banners / retail signage
- Social media posts / stories / reels covers
- Paid advertising creative variations
- Product launch campaign assets
- Print-ready PDF
- Editable source files
- Sales presentation / product proposal

For each deliverable capture:
- Product(s) linked
- Channel / placement
- Quantity / variations
- Dimensions and aspect ratio
- Language
- Copy / CTA
- File format
- Colour mode and resolution
- Due date
- Approval required
- Final output location

### H. Verification and approval
- Product information verified by
- Verification source / attachment
- Packaging dimensions confirmed by
- Artwork content checked by
- Management reviewer
- Approval status
- Revision notes
- Approved version ID
- Approval timestamp

### I. Production and handover
- Print vendor (if relevant)
- Material / finish / quantity
- Proof approval
- Delivery / installation date
- Final files
- Editable source files
- Handover notes
- Archive status

## Conditional form behaviour

- If subtype = Catalogue: show product list, category grouping, catalogue copy, product images, pack images, page count / format, sales audience and export requirements. Hide label-only fields unless a catalogue page needs them.
- If subtype = Packaging / Label: show exact pack variant, dieline, dimensions, pack photos, ingredients, allergens, nutrition, barcode, MRP, manufacturer, storage and print preflight. Require factual content verification before final approval.
- If subtype = Promotional campaign: show objective, offer, audience, campaign dates, channels, CTA, master key visual and campaign asset checklist.
- If subtype = Product photography / mockups: show product reference photos, pack accuracy constraints, shot list, backgrounds, aspect ratios and required image outputs.
- If subtype = Product information completion: show missing data fields, responsible source/person, evidence upload and verification status. Do not require design deliverables to be selected at the start.

## Product Library data model

Recommended entities:
- products: one record per product family
- product_variants: one record per sellable pack size / format
- product_facts: factual content with verification metadata
- product_assets: pack photos, logos, approved images, dielines and artwork
- product_projects: links products / variants to a project
- project_deliverables: design outputs linked to products / variants
- fact_sources: source documents, pack images and approval records

Every factual field should support:
- value
- status: missing / supplied / needs_verification / verified / rejected
- source asset or document
- verified_by
- verified_at
- notes

## Catalogue reference baseline

The uploaded "Surasa Lanka Product Catalogue - Sales Rep - Reference Edition" describes 34 product and pack options across:
- Bottled Drinks
- Frozen Foods
- Chilled Desserts

It includes product names, pack sizes / counts and short catalogue descriptions. Its product index is on page 23. The Manufacturing & Quality page (22) directs users to the actual product pack for net weight / volume and other label details, and says to follow the relevant pack for storage / handling instructions. Therefore the catalogue is a useful product-range reference, but not a substitute for verified label specifications.

Specific asset gap to flag: page 20 notes that pack photos are pending for the 2 kg and 4 kg Watalappam trays. These variants should automatically receive an "Asset missing" flag when imported from this catalogue.

## UX requirements

- Use progressive disclosure: do not show every field at once.
- Display a completion indicator per product and per deliverable.
- Provide "Copy verified details from Product Library" to avoid re-entering facts.
- Allow one project to include many products and variants.
- Allow different deliverables and deadlines per product.
- Separate product facts from marketing copy and creative direction.
- Make missing / unverified facts visually clear.
- AI may identify missing fields and draft non-factual marketing copy, but must not invent factual label data.
- Save drafts automatically and support incomplete forms.

## Acceptance criteria

1. User can create a Product Range & Packaging Design project.
2. User can choose full range, category, selected products or one variant.
3. Form fields change according to project subtype and deliverables.
4. Selected products are linked to the master Product Library.
5. Pack variants have separate sizes, assets and specifications.
6. Every factual product field has a verification state and source.
7. Missing data can be assigned for follow-up without blocking initial project creation.
8. One master project can generate product-level tasks and deliverables.
9. Final approvals reference exact deliverable versions.
10. The project can be reused as a template for future product-range work.
