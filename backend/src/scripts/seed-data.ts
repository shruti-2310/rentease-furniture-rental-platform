import type { Shape } from './demo-images';

/** DEVELOPMENT DEMO DATA ONLY. All names, people and businesses are fictional. */

export interface CategorySeed {
  name: string;
  group: 'furniture' | 'appliances' | 'essentials';
  description: string;
  shape: Shape;
  children?: string[];
}

export const CATEGORIES: CategorySeed[] = [
  { name: 'Beds', group: 'furniture', shape: 'bed', description: 'Single, queen and king beds in solid wood and engineered wood.', children: ['Single Beds', 'Queen Beds', 'King Beds'] },
  { name: 'Sofas', group: 'furniture', shape: 'sofa', description: 'Two-seaters, three-seaters, L-shapes and sofa-cum-beds.', children: ['2 Seater Sofas', '3 Seater Sofas', 'L-Shaped Sofas', 'Sofa Cum Beds'] },
  { name: 'Tables', group: 'furniture', shape: 'table', description: 'Dining, coffee and side tables.', children: ['Dining Tables', 'Coffee Tables'] },
  { name: 'Chairs', group: 'furniture', shape: 'chair', description: 'Dining chairs, accent chairs and recliners.' },
  { name: 'Wardrobes', group: 'furniture', shape: 'wardrobe', description: 'Two and three door wardrobes with lockers.' },
  { name: 'Mattresses', group: 'furniture', shape: 'mattress', description: 'Hygienically packed foam and spring mattresses.' },
  { name: 'Study Tables', group: 'furniture', shape: 'desk', description: 'Compact desks for study and work from home.' },
  { name: 'Office Furniture', group: 'furniture', shape: 'office_chair', description: 'Ergonomic chairs and workstations.' },
  { name: 'Refrigerators', group: 'appliances', shape: 'fridge', description: 'Single door and double door refrigerators.' },
  { name: 'Washing Machines', group: 'appliances', shape: 'washer', description: 'Top load and front load, semi and fully automatic.' },
  { name: 'Air Conditioners', group: 'appliances', shape: 'ac', description: 'Split and window ACs with installation.' },
  { name: 'Televisions', group: 'appliances', shape: 'tv', description: 'Smart LED TVs from 32 to 55 inches.' },
  { name: 'Microwave Ovens', group: 'appliances', shape: 'microwave', description: 'Solo, grill and convection microwaves.' },
  { name: 'Water Purifiers', group: 'appliances', shape: 'purifier', description: 'RO + UV purifiers with free servicing.' },
  { name: 'Dishwashers', group: 'appliances', shape: 'dishwasher', description: 'Countertop and full-size dishwashers.' },
  { name: 'Kitchen Essentials', group: 'essentials', shape: 'kitchen', description: 'Cookware sets, induction cooktops and more.' },
  { name: 'Storage Units', group: 'essentials', shape: 'storage', description: 'Shoe racks, bookshelves and cabinets.' },
  { name: 'Home Accessories', group: 'essentials', shape: 'decor', description: 'Rugs, curtains, planters and decor.' },
  { name: 'Lighting', group: 'essentials', shape: 'lamp', description: 'Floor lamps, table lamps and study lights.' },
];

export interface VendorSeed {
  key: string;
  owner: string;
  email: string;
  phone: string;
  businessName: string;
  gstin: string;
  description: string;
  line1: string;
  postalCode: string;
  cities: Array<'Ahmedabad' | 'Gandhinagar'>;
  status: 'approved' | 'pending';
  businessType: 'furniture' | 'appliances' | 'both';
  services: Array<'installation' | 'assembly' | 'repair' | 'relocation' | 'cleaning'>;
}

export const VENDORS: VendorSeed[] = [
  { key: 'shanti', owner: 'Harsh Mehta', email: 'shanti@vendor.rentease.dev', phone: '9898100001', businessName: 'Shanti Furnishings', gstin: '24AAACS1234A1Z1', description: 'Solid wood furniture rentals in Ahmedabad since 2015.', line1: '14, Sindhu Bhavan Road, Bodakdev', postalCode: '380054', cities: ['Ahmedabad', 'Gandhinagar'], status: 'approved', businessType: 'furniture', services: ['assembly', 'relocation'] },
  { key: 'coolair', owner: 'Nisha Patel', email: 'coolair@vendor.rentease.dev', phone: '9898100002', businessName: 'CoolAir Appliances', gstin: '24AABCC5678B1Z2', description: 'Branded home appliances with free installation and servicing.', line1: '7, CG Road, Navrangpura', postalCode: '380009', cities: ['Ahmedabad', 'Gandhinagar'], status: 'approved', businessType: 'appliances', services: ['installation', 'repair'] },
  { key: 'urbannest', owner: 'Kabir Shah', email: 'urbannest@vendor.rentease.dev', phone: '9898100003', businessName: 'UrbanNest Living', gstin: '24AADCU9012C1Z3', description: 'Contemporary furniture and decor for modern apartments.', line1: '22, Prahlad Nagar Garden Road', postalCode: '380015', cities: ['Ahmedabad'], status: 'approved', businessType: 'furniture', services: ['assembly', 'cleaning'] },
  { key: 'gujhome', owner: 'Meera Desai', email: 'gujhome@vendor.rentease.dev', phone: '9898100004', businessName: 'Gujarat Home Rentals', gstin: '24AAECG3456D1Z4', description: 'Budget-friendly essentials for students and professionals.', line1: '3, Kudasan Road', postalCode: '382421', cities: ['Gandhinagar', 'Ahmedabad'], status: 'approved', businessType: 'both', services: ['assembly', 'installation', 'relocation'] },
  { key: 'newco', owner: 'Rohan Joshi', email: 'newco@vendor.rentease.dev', phone: '9898100005', businessName: 'Sabarmati Decor Co.', gstin: '24AAFCS7890E1Z5', description: 'New vendor awaiting approval.', line1: '9, Riverfront Road', postalCode: '380009', cities: ['Ahmedabad'], status: 'pending', businessType: 'furniture', services: [] },
];

export interface ProductSeed {
  vendor: string;
  category: string;
  sub?: string;
  name: string;
  brand: string;
  condition: 'new' | 'like_new' | 'good' | 'fair';
  /** monthly rent in rupees per tenure */
  plans: Partial<Record<3 | 6 | 9 | 12 | 18 | 24, number>>;
  deposit: number;
  delivery: number;
  installation?: number;
  units: number;
  specs: Array<[string, string]>;
  tags?: string[];
}

export const PRODUCTS: ProductSeed[] = [
  // Furniture — Shanti
  { vendor: 'shanti', category: 'Beds', sub: 'Queen Beds', name: 'Sheesham Wood Queen Bed with Storage', brand: 'WoodCraft', condition: 'like_new', plans: { 3: 1499, 6: 1299, 12: 1099, 24: 949 }, deposit: 3000, delivery: 499, installation: 299, units: 5, specs: [['Size', '60 × 78 in'], ['Material', 'Solid sheesham'], ['Storage', 'Hydraulic']], tags: ['bedroom', 'storage'] },
  { vendor: 'shanti', category: 'Beds', sub: 'King Beds', name: 'Teak Finish King Bed', brand: 'WoodCraft', condition: 'new', plans: { 6: 1699, 12: 1449, 24: 1249 }, deposit: 4000, delivery: 599, installation: 299, units: 3, specs: [['Size', '72 × 78 in'], ['Finish', 'Teak']] },
  { vendor: 'shanti', category: 'Beds', sub: 'Single Beds', name: 'Compact Single Bed', brand: 'HomeLine', condition: 'good', plans: { 3: 699, 6: 599, 12: 499 }, deposit: 1500, delivery: 299, units: 6, specs: [['Size', '36 × 78 in'], ['Material', 'Engineered wood']], tags: ['student'] },
  { vendor: 'shanti', category: 'Wardrobes', name: 'Three Door Wardrobe with Mirror', brand: 'WoodCraft', condition: 'like_new', plans: { 6: 1199, 12: 999, 24: 849 }, deposit: 2500, delivery: 499, installation: 199, units: 4, specs: [['Doors', '3'], ['Height', '6.5 ft'], ['Locker', 'Yes']] },
  { vendor: 'shanti', category: 'Tables', sub: 'Dining Tables', name: 'Six Seater Dining Set', brand: 'WoodCraft', condition: 'good', plans: { 6: 1599, 12: 1349, 24: 1149 }, deposit: 3500, delivery: 599, units: 3, specs: [['Seats', '6'], ['Top', 'Marble finish']] },
  { vendor: 'shanti', category: 'Mattresses', name: 'Orthopedic Memory Foam Mattress (Queen)', brand: 'SleepWell Pro', condition: 'new', plans: { 3: 699, 6: 599, 12: 499 }, deposit: 1500, delivery: 199, units: 8, specs: [['Size', '60 × 78 × 6 in'], ['Type', 'Memory foam']], tags: ['bedroom'] },
  { vendor: 'shanti', category: 'Study Tables', name: 'Study Table with Bookshelf', brand: 'HomeLine', condition: 'like_new', plans: { 3: 549, 6: 449, 12: 399 }, deposit: 1000, delivery: 249, units: 6, specs: [['Width', '42 in'], ['Shelves', '3']], tags: ['student', 'work from home'] },

  // Furniture — UrbanNest
  { vendor: 'urbannest', category: 'Sofas', sub: '3 Seater Sofas', name: 'Velvet Three Seater Sofa', brand: 'UrbanNest', condition: 'new', plans: { 6: 1499, 12: 1299, 24: 1099 }, deposit: 3000, delivery: 499, units: 4, specs: [['Seats', '3'], ['Fabric', 'Velvet'], ['Colour', 'Emerald']], tags: ['living room'] },
  { vendor: 'urbannest', category: 'Sofas', sub: 'L-Shaped Sofas', name: 'L-Shaped Sectional Sofa', brand: 'UrbanNest', condition: 'like_new', plans: { 6: 2199, 12: 1899, 24: 1649 }, deposit: 5000, delivery: 699, units: 2, specs: [['Seats', '5'], ['Fabric', 'Linen blend']] },
  { vendor: 'urbannest', category: 'Sofas', sub: '2 Seater Sofas', name: 'Compact Two Seater Sofa', brand: 'Nordic Home', condition: 'good', plans: { 3: 999, 6: 849, 12: 749 }, deposit: 2000, delivery: 399, units: 5, specs: [['Seats', '2'], ['Width', '58 in']] },
  { vendor: 'urbannest', category: 'Sofas', sub: 'Sofa Cum Beds', name: 'Sofa Cum Bed with Storage', brand: 'Nordic Home', condition: 'like_new', plans: { 3: 1199, 6: 999, 12: 899 }, deposit: 2500, delivery: 399, units: 3, specs: [['Opens to', '72 × 58 in']], tags: ['student'] },
  { vendor: 'urbannest', category: 'Tables', sub: 'Coffee Tables', name: 'Round Coffee Table', brand: 'Nordic Home', condition: 'new', plans: { 3: 399, 6: 349, 12: 299 }, deposit: 800, delivery: 199, units: 6, specs: [['Diameter', '30 in'], ['Top', 'Oak veneer']], tags: ['living room'] },
  { vendor: 'urbannest', category: 'Chairs', name: 'Accent Lounge Chair', brand: 'Nordic Home', condition: 'new', plans: { 3: 549, 6: 499, 12: 449 }, deposit: 1200, delivery: 199, units: 4, specs: [['Upholstery', 'Boucle']] },
  { vendor: 'urbannest', category: 'Chairs', name: 'Recliner Chair', brand: 'ComfortPlus', condition: 'like_new', plans: { 6: 999, 12: 849 }, deposit: 2500, delivery: 299, units: 3, specs: [['Recline', 'Manual, 3 positions']] },
  { vendor: 'urbannest', category: 'Office Furniture', name: 'Ergonomic Mesh Office Chair', brand: 'ErgoMax', condition: 'new', plans: { 3: 499, 6: 449, 12: 399 }, deposit: 1500, delivery: 149, units: 8, specs: [['Lumbar support', 'Adjustable'], ['Armrests', '3D']], tags: ['work from home'] },
  { vendor: 'urbannest', category: 'Office Furniture', name: 'Height Adjustable Work Desk', brand: 'ErgoMax', condition: 'new', plans: { 6: 1299, 12: 1099 }, deposit: 3000, delivery: 399, installation: 199, units: 3, specs: [['Height range', '28–48 in'], ['Motor', 'Dual']], tags: ['work from home'] },
  { vendor: 'urbannest', category: 'Home Accessories', name: 'Handwoven Cotton Rug', brand: 'Kutch Weaves', condition: 'new', plans: { 3: 199, 6: 179, 12: 149 }, deposit: 500, delivery: 99, units: 6, specs: [['Size', '5 × 7 ft']] },
  { vendor: 'urbannest', category: 'Lighting', name: 'Arc Floor Lamp', brand: 'Lumen', condition: 'new', plans: { 3: 249, 6: 219, 12: 199 }, deposit: 600, delivery: 99, units: 5, specs: [['Height', '6 ft'], ['Bulb', 'E27 LED']] },

  // Appliances — CoolAir
  { vendor: 'coolair', category: 'Refrigerators', name: 'Double Door Refrigerator 265 L', brand: 'FrostKing', condition: 'like_new', plans: { 3: 1299, 6: 1099, 12: 949, 24: 849 }, deposit: 3000, delivery: 399, units: 5, specs: [['Capacity', '265 L'], ['Energy rating', '3 star'], ['Type', 'Frost free']], tags: ['kitchen'] },
  { vendor: 'coolair', category: 'Refrigerators', name: 'Single Door Refrigerator 190 L', brand: 'FrostKing', condition: 'good', plans: { 3: 749, 6: 649, 12: 549 }, deposit: 2000, delivery: 299, units: 6, specs: [['Capacity', '190 L'], ['Energy rating', '4 star']], tags: ['student', 'kitchen'] },
  { vendor: 'coolair', category: 'Washing Machines', name: 'Front Load Washing Machine 7 kg', brand: 'AquaClean', condition: 'like_new', plans: { 3: 1199, 6: 999, 12: 849 }, deposit: 3000, delivery: 299, installation: 299, units: 4, specs: [['Capacity', '7 kg'], ['Type', 'Fully automatic front load']] },
  { vendor: 'coolair', category: 'Washing Machines', name: 'Top Load Washing Machine 6.5 kg', brand: 'AquaClean', condition: 'good', plans: { 3: 799, 6: 699, 12: 599 }, deposit: 2000, delivery: 299, installation: 199, units: 5, specs: [['Capacity', '6.5 kg'], ['Type', 'Fully automatic top load']], tags: ['student'] },
  { vendor: 'coolair', category: 'Air Conditioners', name: '1.5 Ton Inverter Split AC', brand: 'Polar', condition: 'like_new', plans: { 3: 2199, 6: 1899, 12: 1599 }, deposit: 5000, delivery: 499, installation: 999, units: 6, specs: [['Capacity', '1.5 ton'], ['Energy rating', '5 star'], ['Inverter', 'Yes']], tags: ['summer'] },
  { vendor: 'coolair', category: 'Air Conditioners', name: '1 Ton Window AC', brand: 'Polar', condition: 'good', plans: { 3: 1499, 6: 1299 }, deposit: 3500, delivery: 399, installation: 699, units: 3, specs: [['Capacity', '1 ton'], ['Energy rating', '3 star']] },
  { vendor: 'coolair', category: 'Televisions', name: '43" 4K Smart LED TV', brand: 'Vistara', condition: 'new', plans: { 3: 1199, 6: 999, 12: 849 }, deposit: 3000, delivery: 299, installation: 299, units: 5, specs: [['Screen', '43 in'], ['Resolution', '4K UHD'], ['OS', 'Smart TV']], tags: ['living room'] },
  { vendor: 'coolair', category: 'Televisions', name: '32" HD Smart LED TV', brand: 'Vistara', condition: 'like_new', plans: { 3: 699, 6: 599, 12: 499 }, deposit: 1500, delivery: 199, installation: 199, units: 6, specs: [['Screen', '32 in'], ['Resolution', 'HD ready']], tags: ['student'] },
  { vendor: 'coolair', category: 'Microwave Ovens', name: '25 L Convection Microwave', brand: 'ChefMate', condition: 'new', plans: { 3: 499, 6: 449, 12: 399 }, deposit: 1200, delivery: 149, units: 6, specs: [['Capacity', '25 L'], ['Type', 'Convection']], tags: ['kitchen'] },
  { vendor: 'coolair', category: 'Water Purifiers', name: 'RO + UV Water Purifier', brand: 'PureFlow', condition: 'new', plans: { 3: 449, 6: 399, 12: 349 }, deposit: 1000, delivery: 149, installation: 199, units: 7, specs: [['Technology', 'RO + UV + UF'], ['Storage', '7 L']], tags: ['kitchen'] },
  { vendor: 'coolair', category: 'Dishwashers', name: '12 Place Setting Dishwasher', brand: 'AquaClean', condition: 'like_new', plans: { 6: 1199, 12: 999 }, deposit: 3000, delivery: 299, installation: 299, units: 2, specs: [['Place settings', '12'], ['Wash programmes', '6']] },

  // Essentials — Gujarat Home Rentals
  { vendor: 'gujhome', category: 'Kitchen Essentials', name: 'Induction Cooktop with Cookware Set', brand: 'ChefMate', condition: 'new', plans: { 3: 299, 6: 249, 12: 199 }, deposit: 700, delivery: 99, units: 8, specs: [['Power', '2000 W'], ['Includes', 'Kadhai, pan, pressure cooker']], tags: ['student', 'kitchen'] },
  { vendor: 'gujhome', category: 'Storage Units', name: 'Five Tier Bookshelf', brand: 'HomeLine', condition: 'good', plans: { 3: 249, 6: 199, 12: 179 }, deposit: 600, delivery: 149, units: 6, specs: [['Tiers', '5'], ['Height', '5.5 ft']], tags: ['student'] },
  { vendor: 'gujhome', category: 'Storage Units', name: 'Shoe Rack Cabinet', brand: 'HomeLine', condition: 'like_new', plans: { 3: 199, 6: 169, 12: 149 }, deposit: 500, delivery: 99, units: 6, specs: [['Pairs', '15']] },
  { vendor: 'gujhome', category: 'Beds', sub: 'Single Beds', name: 'Metal Frame Single Bed', brand: 'SteelNest', condition: 'good', plans: { 3: 549, 6: 449, 12: 399 }, deposit: 1200, delivery: 249, units: 8, specs: [['Size', '36 × 75 in'], ['Material', 'Powder-coated steel']], tags: ['student'] },
  { vendor: 'gujhome', category: 'Mattresses', name: 'Single Foam Mattress', brand: 'SleepWell Pro', condition: 'new', plans: { 3: 299, 6: 249, 12: 199 }, deposit: 600, delivery: 99, units: 10, specs: [['Size', '36 × 75 × 4 in']], tags: ['student'] },
  { vendor: 'gujhome', category: 'Study Tables', name: 'Foldable Study Desk', brand: 'SteelNest', condition: 'like_new', plans: { 3: 249, 6: 199, 12: 179 }, deposit: 500, delivery: 99, units: 8, specs: [['Width', '32 in'], ['Foldable', 'Yes']], tags: ['student'] },
  { vendor: 'gujhome', category: 'Lighting', name: 'LED Study Lamp', brand: 'Lumen', condition: 'new', plans: { 3: 99, 6: 89, 12: 79 }, deposit: 300, delivery: 49, units: 10, specs: [['Brightness', '3 levels'], ['Power', 'USB']], tags: ['student'] },
];

export const CUSTOMERS = [
  { name: 'Riya Shah', email: 'riya@customer.rentease.dev', phone: '9876500001', area: 'Satellite', line1: 'B-402, Shivalik Heights', postalCode: '380015' },
  { name: 'Aarav Trivedi', email: 'aarav@customer.rentease.dev', phone: '9876500002', area: 'Bopal', line1: 'C-11, Sun Residency', postalCode: '380058' },
  { name: 'Ananya Iyer', email: 'ananya@customer.rentease.dev', phone: '9876500003', area: 'Navrangpura', line1: '5th Floor, Sahajanand Complex', postalCode: '380009' },
  { name: 'Vikram Rao', email: 'vikram@customer.rentease.dev', phone: '9876500004', area: 'Thaltej', line1: 'A-23, Gulmohar Park', postalCode: '380054' },
  { name: 'Sneha Kapoor', email: 'sneha@customer.rentease.dev', phone: '9876500005', area: 'Prahlad Nagar', line1: '804, Titanium City Centre', postalCode: '380015' },
];

export const STAFF = [
  { vendor: 'shanti', name: 'Ravi Kumar', email: 'ravi@staff.rentease.dev', phone: '9833300001', vehicle: 'GJ01AB1234' },
  { vendor: 'coolair', name: 'Imran Shaikh', email: 'imran@staff.rentease.dev', phone: '9833300002', vehicle: 'GJ01CD5678' },
  { vendor: null, name: 'Pooja Solanki', email: 'pooja@staff.rentease.dev', phone: '9833300003', vehicle: 'GJ18EF9012' },
];

export const FAQS: Array<[string, string, string]> = [
  ['how-it-works', 'How does renting on RentEase work?', 'Choose products and a rental plan, pick a delivery slot and pay the first month’s rent plus a refundable deposit. We deliver and install; you pay monthly after that.'],
  ['deposit-refund', 'When do I get my security deposit back?', 'After pickup and inspection at the end of your rental. Any approved charges (late return, damage you agreed to) are deducted and the rest is refunded.'],
  ['maintenance', 'What if something stops working?', 'Raise a maintenance ticket from your dashboard. Repairs due to normal wear and tear are free.'],
  ['extend', 'Can I extend my rental?', 'Yes. Request an extension from your active rental; the vendor confirms availability and the new end date.'],
  ['early-return', 'Can I return products early?', 'Most products allow early returns after a minimum period, with a small fee shown before you confirm.'],
  ['relocation', 'Do you deliver outside Ahmedabad?', 'We currently serve Ahmedabad and Gandhinagar, with more cities coming soon.'],
];

export const TESTIMONIALS: Array<[string, string, string, number]> = [
  ['riya', 'Riya S., Satellite', 'Moved to Ahmedabad for a new job and had a furnished flat within two days. The bedroom package was spot on.', 5],
  ['aarav', 'Aarav T., Bopal', 'The AC was installed the same day it was delivered. Paying monthly beats spending ₹40,000 upfront.', 5],
  ['ananya', 'Ananya I., Navrangpura', 'Raised a ticket for the washing machine and a technician came the next morning. Impressed.', 4],
  ['vikram', 'Vikram R., Thaltej', 'Extended my sofa rental twice without any paperwork. Very smooth.', 5],
];
