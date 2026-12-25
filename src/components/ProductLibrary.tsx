import { useMemo, useState } from 'react';
import { AlertTriangle, Box, Search } from 'lucide-react';
import { productCatalog, productCategoryCounts, type ProductCategory } from '../data/productCatalog';

export default function ProductLibrary() {
  const [category, setCategory] = useState<ProductCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const products = useMemo(() => productCatalog.filter(product =>
    (category === 'All' || product.category === category) &&
    (product.name.toLowerCase().includes(search.toLowerCase()) || product.subcategory.toLowerCase().includes(search.toLowerCase()))
  ), [category, search]);
  const variantCount = products.reduce((sum, product) => sum + product.variants.length, 0);
  return <div className="page">
    <div className="page-intro"><div><h2>Product Information Library</h2><p>Catalogue-based product families and pack variants. Verify official pack facts before artwork approval.</p></div><span className="library-total">{variantCount} pack variants</span></div>
    <div className="product-stats"><div><b>{productCatalog.length}</b><span>Product families</span></div><div><b>{productCategoryCounts['Bottled Drinks']}</b><span>Bottled drinks packs</span></div><div><b>{productCategoryCounts['Frozen Foods']}</b><span>Frozen food packs</span></div><div><b>{productCategoryCounts['Chilled Desserts']}</b><span>Chilled dessert packs</span></div></div>
    <div className="panel"><div className="product-library-toolbar"><div className="product-search"><Search size={14}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product or category"/></div><select value={category} onChange={e => setCategory(e.target.value as ProductCategory | 'All')}><option>All</option><option>Bottled Drinks</option><option>Frozen Foods</option><option>Chilled Desserts</option></select></div>
      <div className="library-list">{products.map(product => <article className="library-product" key={product.id}><div className="library-product-main"><div className="library-product-icon"><Box size={17}/></div><div><b>{product.name}</b><span>{product.category} · {product.subcategory}</span><p>{product.description}</p></div></div><div className="library-variants">{product.variants.map(variant => <div className="library-variant" key={variant.id}><span>{variant.label}</span><small>Catalogue p.{variant.cataloguePage}</small>{variant.packPhotoPending && <em><AlertTriangle size={12}/> Pack photo pending</em>}</div>)}</div></article>)}</div>
    </div>
    <div className="catalogue-source-note"><AlertTriangle size={15}/><span>Catalogue reference provides names, pack sizes and short descriptions. Ingredients, allergens, nutrition, barcode, MRP, manufacturer and storage details must be verified against the actual pack or an approved company specification. Watalappam 2 kg and 4 kg pack photos are marked pending as noted on catalogue page 20.</span></div>
  </div>;
}
