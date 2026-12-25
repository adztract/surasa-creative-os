export type ProductCategory = 'Bottled Drinks' | 'Frozen Foods' | 'Chilled Desserts';

export interface ProductVariant {
  id: string;
  label: string;
  packSize: string;
  packCount?: string;
  cap?: string;
  packaging?: string;
  cataloguePage: number;
  packPhotoPending?: boolean;
}

export interface CatalogProduct {
  id: string;
  name: string;
  category: ProductCategory;
  subcategory: string;
  description: string;
  cataloguePage: number;
  variants: ProductVariant[];
}

const p = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const v = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const productCatalog: CatalogProduct[] = [
  { id:p(1), name:'Passion Juice', category:'Bottled Drinks', subcategory:'Tropical Fruit Drinks', description:'A bright, tangy fruit drink with the taste of passion fruit.', cataloguePage:3, variants:[{id:v(1),label:'200 mL',packSize:'200 mL',cataloguePage:3}] },
  { id:p(2), name:'Mix Fruit Juice', category:'Bottled Drinks', subcategory:'Tropical Fruit Drinks', description:'A mixed fruit drink with a sweet, fruity finish.', cataloguePage:3, variants:[{id:v(2),label:'200 mL',packSize:'200 mL',cataloguePage:3}] },
  { id:p(3), name:'Orange Juice', category:'Bottled Drinks', subcategory:'Citrus Drinks', description:'An orange drink with a bright citrus taste.', cataloguePage:4, variants:[{id:v(3),label:'200 mL · Red cap',packSize:'200 mL',cap:'Red cap',cataloguePage:4}] },
  { id:p(4), name:'Lemon Juice', category:'Bottled Drinks', subcategory:'Citrus Drinks', description:'A light lemon drink with a tangy citrus finish.', cataloguePage:4, variants:[{id:v(4),label:'200 mL · White cap',packSize:'200 mL',cap:'White cap',cataloguePage:4}] },
  { id:p(5), name:'Strawberry Drinking Yoghurt', category:'Bottled Drinks', subcategory:'Drinking Yoghurt', description:'Smooth drinking yoghurt with a sweet strawberry flavour.', cataloguePage:5, variants:[{id:v(5),label:'200 mL',packSize:'200 mL',cataloguePage:5}] },
  { id:p(6), name:'Vanilla Drinking Yoghurt', category:'Bottled Drinks', subcategory:'Drinking Yoghurt', description:'Smooth drinking yoghurt with a mellow vanilla finish.', cataloguePage:5, variants:[{id:v(6),label:'200 mL',packSize:'200 mL',cataloguePage:5}] },

  { id:p(7), name:'Kottu Rotti', category:'Frozen Foods', subcategory:'Kottu & Paratha', description:'Chopped rotti for preparing Sri Lankan kottu.', cataloguePage:7, variants:[{id:v(7),label:'500 g',packSize:'500 g',cataloguePage:7},{id:v(8),label:'5 kg',packSize:'5 kg',cataloguePage:8}] },
  { id:p(8), name:'Butter Cut Kottu Rotti', category:'Frozen Foods', subcategory:'Kottu & Paratha', description:'Cut rotti for pan-tossed kottu with your choice of additions.', cataloguePage:7, variants:[{id:v(9),label:'1 kg',packSize:'1 kg',cataloguePage:7}] },
  { id:p(9), name:'Roasted Plain Paratha', category:'Frozen Foods', subcategory:'Kottu & Paratha', description:'Roasted plain flatbread for meals and wraps.', cataloguePage:8, variants:[{id:v(10),label:'500 g / 6 pcs',packSize:'500 g',packCount:'6 pcs',cataloguePage:8}] },
  { id:p(10), name:'Vegetable Samosa', category:'Frozen Foods', subcategory:'Vegetable Short Eats', description:'Triangular pastry filled with a savoury vegetable mixture.', cataloguePage:9, variants:[{id:v(11),label:'276 g / 6 pcs',packSize:'276 g',packCount:'6 pcs',cataloguePage:9}] },
  { id:p(11), name:'Vegetable Roti', category:'Frozen Foods', subcategory:'Vegetable Short Eats', description:'Folded roti with a savoury vegetable filling.', cataloguePage:9, variants:[{id:v(12),label:'470 g / 6 pcs',packSize:'470 g',packCount:'6 pcs',cataloguePage:9}] },
  { id:p(12), name:'Fish Chinese Rolls', category:'Frozen Foods', subcategory:'Rolls & Pizza Bread', description:'A Sri Lankan short eat with a breaded exterior and fish filling.', cataloguePage:10, variants:[{id:v(13),label:'400 g / 6 pcs',packSize:'400 g',packCount:'6 pcs',cataloguePage:10}] },
  { id:p(13), name:'Pizza Bread with Mix Herb', category:'Frozen Foods', subcategory:'Rolls & Pizza Bread', description:'Pizza bases with mixed herbs and room for your own toppings.', cataloguePage:10, variants:[{id:v(14),label:'200 g / 4 pcs',packSize:'200 g',packCount:'4 pcs',cataloguePage:10}] },
  { id:p(14), name:'Samosa Sheets', category:'Frozen Foods', subcategory:'Samosa Sheets', description:'Pastry sheets for folding around a savoury filling.', cataloguePage:11, variants:[{id:v(15),label:'1 kg / 50 sheets',packSize:'1 kg',packCount:'50 sheets',cataloguePage:11}] },
  { id:p(15), name:'Egg Roll & Samosa Sheets', category:'Frozen Foods', subcategory:'Samosa Sheets', description:'Sheets for preparing egg rolls or samosas.', cataloguePage:11, variants:[{id:v(16),label:'435 g / 20 pcs',packSize:'435 g',packCount:'20 pcs',cataloguePage:11}] },
  { id:p(16), name:'Pearly Feeds Roll Sheets', category:'Frozen Foods', subcategory:'Roll Sheets', description:'Sheets for wrapping a choice of savoury fillings.', cataloguePage:12, variants:[{id:v(17),label:'1 kg / 45 pcs',packSize:'1 kg',packCount:'45 pcs',cataloguePage:12}] },
  { id:p(17), name:'Roll Sheets', category:'Frozen Foods', subcategory:'Roll Sheets', description:'Roll sheets in a smaller pack, suited to home preparation and smaller batches.', cataloguePage:12, variants:[{id:v(18),label:'380 g / 20 pcs',packSize:'380 g',packCount:'20 pcs',cataloguePage:12}] },
  { id:p(18), name:'Tortilla Sheets (White Flour)', category:'Frozen Foods', subcategory:'Wraps & Egg Roti', description:'Tortilla sheets for vegetables, meat or other fillings.', cataloguePage:13, variants:[{id:v(19),label:'960 g / 12 sheets',packSize:'960 g',packCount:'12 sheets',cataloguePage:13}] },
  { id:p(19), name:'Egg Roti Sheets', category:'Frozen Foods', subcategory:'Wraps & Egg Roti', description:'Sheets for serving plain or folded around a savoury filling.', cataloguePage:13, variants:[{id:v(20),label:'760 g / 22 pcs',packSize:'760 g',packCount:'22 pcs',cataloguePage:13}] },
  { id:p(20), name:'Puff Pastry Sheets', category:'Frozen Foods', subcategory:'Pastry Sheets', description:'Puff pastry sheets for turnovers, pies and other bakes.', cataloguePage:14, variants:[{id:v(21),label:'3.5 kg / 66 pcs',packSize:'3.5 kg',packCount:'66 pcs',cataloguePage:14}] },
  { id:p(21), name:'Patties Sheets', category:'Frozen Foods', subcategory:'Pastry Sheets', description:'Pastry sheets for filling and folding into half-moon patties.', cataloguePage:14, variants:[{id:v(22),label:'2.7 kg / 72 pcs',packSize:'2.7 kg',packCount:'72 pcs',cataloguePage:14}] },

  { id:p(22), name:'Cream Caramel', category:'Chilled Desserts', subcategory:'Caramel Desserts', description:'A smooth caramel dessert with a caramel topping. Serve chilled as an individual dessert.', cataloguePage:16, variants:[{id:v(23),label:'80 g',packSize:'80 g',cataloguePage:16}] },
  { id:p(23), name:'Caramel Pudding', category:'Chilled Desserts', subcategory:'Caramel Desserts & Puddings', description:'A soft caramel pudding to enjoy chilled.', cataloguePage:16, variants:[{id:v(24),label:'200 g',packSize:'200 g',cataloguePage:16},{id:v(25),label:'500 g',packSize:'500 g',cataloguePage:17}] },
  { id:p(24), name:'Jelly Pudding', category:'Chilled Desserts', subcategory:'Puddings', description:'A colourful jelly dessert to enjoy chilled.', cataloguePage:17, variants:[{id:v(26),label:'80 g',packSize:'80 g',cataloguePage:17}] },
  { id:p(25), name:'Watalappam', category:'Chilled Desserts', subcategory:'Watalappam', description:'Traditional Sri Lankan watalappam in individual, sharing and foil-tray packs.', cataloguePage:18, variants:[{id:v(27),label:'80 g / Small cup',packSize:'80 g',packaging:'Small cup',cataloguePage:18},{id:v(28),label:'200 g',packSize:'200 g',cataloguePage:18},{id:v(29),label:'500 g',packSize:'500 g',cataloguePage:19},{id:v(30),label:'1 kg / Foil tray',packSize:'1 kg',packaging:'Foil tray',cataloguePage:19},{id:v(31),label:'2 kg / Foil tray',packSize:'2 kg',packaging:'Foil tray',cataloguePage:20,packPhotoPending:true},{id:v(32),label:'4 kg / Foil tray',packSize:'4 kg',packaging:'Foil tray',cataloguePage:20,packPhotoPending:true}] },
  { id:p(26), name:'Jelly Yoghurt', category:'Chilled Desserts', subcategory:'Yoghurt & Kiri Pani', description:'Creamy yoghurt paired with a colourful layer of jelly.', cataloguePage:21, variants:[{id:v(33),label:'80 g',packSize:'80 g',cataloguePage:21}] },
  { id:p(27), name:'Kiri Pani', category:'Chilled Desserts', subcategory:'Yoghurt & Kiri Pani', description:'A sweet, chilled dessert inspired by a familiar Sri Lankan pairing.', cataloguePage:21, variants:[{id:v(34),label:'160 mL',packSize:'160 mL',cataloguePage:21}] }
];

export const allProductVariants = productCatalog.flatMap(product =>
  product.variants.map(variant => ({ ...variant, productId: product.id, productName: product.name, category: product.category, subcategory: product.subcategory, description: product.description }))
);

export const productCategoryCounts = {
  'Bottled Drinks': productCatalog.filter(item => item.category === 'Bottled Drinks').reduce((sum, item) => sum + item.variants.length, 0),
  'Frozen Foods': productCatalog.filter(item => item.category === 'Frozen Foods').reduce((sum, item) => sum + item.variants.length, 0),
  'Chilled Desserts': productCatalog.filter(item => item.category === 'Chilled Desserts').reduce((sum, item) => sum + item.variants.length, 0)
};
