import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, ChevronUp, CircleAlert, ClipboardList, Search, Sparkles, X } from 'lucide-react';
import { allProductVariants, type ProductCategory } from '../data/productCatalog';
import type { Priority, WorkSource, WorkType } from '../types';

export type ProjectType = 'product_range' | 'campaign' | 'social_media' | 'video' | 'event' | 'graphic_design';
export interface ProjectDraft {
  title: string;
  project_type: ProjectType;
  project_subtype: string;
  source: WorkSource;
  category: WorkType;
  priority: Priority;
  due_date: string;
  scope_type: string;
  selected_variant_ids: string[];
  objective: string;
  target_audience: string;
  creative_direction: string;
  deliverables: string[];
  information_needed: string[];
  packaging: Record<string, string>;
  catalogue: Record<string, string>;
  product_facts: Record<string, string>;
  notes: string;
}

interface Props {
  onClose: () => void;
  onSave: (draft: ProjectDraft) => Promise<void>;
}

const typeOptions: { value: ProjectType; label: string; description: string; category: WorkType }[] = [
  { value: 'product_range', label: 'Product Range & Packaging', description: 'Product information, catalogue, labels and pack variants.', category: 'packaging' },
  { value: 'campaign', label: 'Campaign & Promotion', description: 'Promotional planning, banners, offers and campaign assets.', category: 'campaign' },
  { value: 'social_media', label: 'Social Media & Paid Ads', description: 'Content plans, social creatives and advertising variations.', category: 'social_media' },
  { value: 'video', label: 'Video & Motion', description: 'Video briefs, editing, reels and motion graphics.', category: 'video' },
  { value: 'event', label: 'Event Creative Production', description: 'Event plan, invitations, stage, signage and coverage.', category: 'event' },
  { value: 'graphic_design', label: 'General Graphic Design', description: 'Corporate, print, digital and other design requests.', category: 'graphic_design' }
];

const deliverableOptions: Record<ProjectType, { id: string; label: string }[]> = {
  product_range: [
    { id: 'product_catalogue', label: 'Product catalogue / sales catalogue' },
    { id: 'product_range_sheet', label: 'Product range / category sheet' },
    { id: 'packaging_label', label: 'Packaging label / full wrap' },
    { id: 'pack_mockup', label: 'Pack mockups / 3D renders' },
    { id: 'product_photography', label: 'Product photography / hero visuals' },
    { id: 'product_promotion', label: 'Promotional banners / posters' },
    { id: 'social_creatives', label: 'Social media creatives' },
    { id: 'paid_ad_creatives', label: 'Paid advertising variations' },
    { id: 'product_information', label: 'Product information completion' },
    { id: 'print_ready', label: 'Print-ready files / source files' }
  ],
  campaign: [
    { id: 'campaign_key_visual', label: 'Campaign key visual' }, { id: 'banners', label: 'Promotional banners / posters' },
    { id: 'social_creatives', label: 'Social media posts / stories' }, { id: 'paid_ad_creatives', label: 'Paid ad creative variations' },
    { id: 'video', label: 'Campaign video / reels' }, { id: 'retail_materials', label: 'Retail / point-of-sale materials' }
  ],
  social_media: [
    { id: 'content_calendar', label: 'Content calendar' }, { id: 'social_creatives', label: 'Posts / stories / carousels' },
    { id: 'reels', label: 'Reels / short-form video' }, { id: 'paid_ad_creatives', label: 'Paid ad variations' },
    { id: 'captions', label: 'Captions / copy / CTA' }, { id: 'performance_report', label: 'Performance report' }
  ],
  video: [
    { id: 'video_script', label: 'Script / storyboard' }, { id: 'video_edit', label: 'Video editing / final cut' },
    { id: 'motion_graphics', label: 'Motion graphics / titles' }, { id: 'subtitles', label: 'Subtitles / captions' },
    { id: 'thumbnail', label: 'Thumbnail / cover design' }, { id: 'multi_format', label: 'Multiple aspect-ratio exports' }
  ],
  event: [
    { id: 'event_key_visual', label: 'Event key visual' }, { id: 'invitation', label: 'Invitation / ticket' },
    { id: 'stage_backdrop', label: 'Stage backdrop / screen graphics' }, { id: 'banners_signage', label: 'Banners / signage / standees' },
    { id: 'social_creatives', label: 'Event social media creatives' }, { id: 'event_video', label: 'Photography / highlight video' }
  ],
  graphic_design: [
    { id: 'digital_design', label: 'Digital graphic design' }, { id: 'print_design', label: 'Print design / artwork' },
    { id: 'corporate_design', label: 'Corporate collateral' }, { id: 'brand_identity', label: 'Brand identity / guidelines' },
    { id: 'photo_editing', label: 'Image editing / mockups' }, { id: 'presentation', label: 'Presentation / catalogue' }
  ]
};

const infoFields = [
  { id: 'ingredients', label: 'Ingredients list' }, { id: 'allergens', label: 'Allergen declaration' },
  { id: 'nutrition', label: 'Nutrition facts' }, { id: 'manufacturer', label: 'Manufacturer details' },
  { id: 'barcode', label: 'Barcode / GTIN' }, { id: 'mrp', label: 'MRP / pricing' },
  { id: 'storage', label: 'Storage & handling' }, { id: 'shelf_life', label: 'Shelf life / date coding' },
  { id: 'preparation', label: 'Preparation instructions' }, { id: 'pack_dimensions', label: 'Pack / label dimensions' },
  { id: 'pack_photos', label: 'Pack photos / product images' }, { id: 'claims', label: 'Approved product claims' }
];

const inputTypes: Record<string, string> = {
  product_range: 'Product Range & Packaging Design', campaign: 'Campaign & Promotion',
  social_media: 'Social Media & Paid Advertising', video: 'Video & Motion Production',
  event: 'Event Creative Production', graphic_design: 'Graphic Design'
};

export default function ProductProjectWizard({ onClose, onSave }: Props) {
  const [step, setStep] = useState(1);
  const [projectType, setProjectType] = useState<ProjectType>('product_range');
  const [title, setTitle] = useState('Product Range Design Project');
  const [source, setSource] = useState<WorkSource>('management');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [scope, setScope] = useState('full_range');
  const [category, setCategory] = useState<ProductCategory | 'All'>('All');
  const [search, setSearch] = useState('');
  const [selectedVariants, setSelectedVariants] = useState<string[]>(() => allProductVariants.map(item => item.id));
  const [deliverables, setDeliverables] = useState<string[]>([]);
  const [objective, setObjective] = useState('');
  const [audience, setAudience] = useState('');
  const [direction, setDirection] = useState('');
  const [notes, setNotes] = useState('');
  const [informationNeeded, setInformationNeeded] = useState<string[]>(['ingredients','nutrition','barcode','mrp','pack_dimensions','pack_photos']);
  const [packaging, setPackaging] = useState({ material:'', label_width:'', label_height:'', dieline:'', print_colour:'CMYK', resolution:'300 DPI', language:'Sinhala / English', manufacturer:'', barcode:'', mrp:'', ingredients:'', allergens:'', nutrition:'', storage:'' });
  const [catalogue, setCatalogue] = useState({ format:'A4 Portrait', audience:'Sales representatives', page_count:'', copy_status:'Needs review', image_status:'Needs review' });
  const [productFacts, setProductFacts] = useState({ ingredients:'', allergens:'', nutrition:'', manufacturer:'', barcode:'', mrp:'', storage:'', shelf_life:'', preparation:'', claims:'' });
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<string[]>(['Bottled Drinks']);

  const selectedType = typeOptions.find(option => option.value === projectType)!;
  const selectedDeliverables = deliverableOptions[projectType];
  const needsPackaging = projectType === 'product_range' && deliverables.includes('packaging_label');
  const needsCatalogue = projectType === 'product_range' && deliverables.includes('product_catalogue');
  const needsProductInfo = projectType === 'product_range' && (deliverables.includes('product_information') || needsPackaging || needsCatalogue);
  const filteredVariants = useMemo(() => allProductVariants.filter(item =>
    (category === 'All' || item.category === category) &&
    (item.productName.toLowerCase().includes(search.toLowerCase()) || item.label.toLowerCase().includes(search.toLowerCase()))
  ), [category, search]);

  function chooseType(value: ProjectType) {
    setProjectType(value);
    setDeliverables([]);
    setSelectedVariants(value === 'product_range' ? allProductVariants.map(item => item.id) : []);
    setScope(value === 'product_range' ? 'full_range' : 'single_project');
    const option = typeOptions.find(item => item.value === value)!;
    setTitle(value === 'product_range' ? 'Product Range Design Project' : option.label + ' Project');
  }
  function toggleVariant(id: string) {
    setSelectedVariants(current => scope === 'single_variant' ? (current.includes(id) ? [] : [id]) : current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }
  function toggleDeliverable(id: string) {
    setDeliverables(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }
  function toggleInfo(id: string) {
    setInformationNeeded(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }
  function setPackField(key: string, value: string) { setPackaging(current => ({ ...current, [key]: value })); }
  function setCatalogueField(key: string, value: string) { setCatalogue(current => ({ ...current, [key]: value })); }
  function setProductFact(key: string, value: string) { setProductFacts(current => ({ ...current, [key]: value })); }

  async function submit() {
    if (!title.trim() || !deliverables.length) return;
    if (projectType === 'product_range' && selectedVariants.length === 0) return;
    setSaving(true);
    await onSave({
      title: title.trim(), project_type: projectType, project_subtype: inputTypes[projectType],
      source, category: selectedType.category, priority, due_date: dueDate, scope_type: scope,
      selected_variant_ids: selectedVariants, objective, target_audience: audience,
      creative_direction: direction, deliverables, information_needed: informationNeeded,
      packaging, catalogue, product_facts: productFacts, notes
    });
    setSaving(false);
  }

  const stepNames = ['Project Setup', 'Scope & Deliverables', 'Information', 'Review'];

  return <div className="wizard-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div className="project-wizard">
      <header className="wizard-header">
        <div><p className="eyebrow">PROJECT BUILDER · DYNAMIC BRIEF</p><h2>Create a project</h2><p className="wizard-subtitle">Choose the work type. The brief adapts to what this project needs.</p></div>
        <button className="icon-button" onClick={onClose} disabled={saving}><X size={17}/></button>
      </header>
      <div className="wizard-progress">{stepNames.map((name, index) => <div className={step === index + 1 ? 'wizard-step active' : step > index + 1 ? 'wizard-step complete' : 'wizard-step'} key={name}><span>{step > index + 1 ? <Check size={12}/> : index + 1}</span><small>{name}</small></div>)}</div>

      {step === 1 && <div className="wizard-body">
        <div className="form-section"><div className="section-heading"><div><h3>01 · Select project type</h3><p>Choose a type to load the relevant fields and workflow.</p></div><span className="section-count">6 TYPES</span></div>
          <div className="project-type-grid">{typeOptions.map(option => <button key={option.value} type="button" onClick={() => chooseType(option.value)} className={projectType === option.value ? 'project-type-card selected' : 'project-type-card'}><span className="type-check">{projectType === option.value ? <CheckCircle2 size={16}/> : <ClipboardList size={16}/>}</span><b>{option.label}</b><small>{option.description}</small></button>)}</div>
        </div>
        <div className="form-section"><div className="section-heading"><div><h3>02 · Project details</h3><p>Basic information used across every project type.</p></div></div>
          <div className="wizard-fields">
            <label className="field full">Project name<input value={title} onChange={e => setTitle(e.target.value)} placeholder="Enter project name"/></label>
            <label className="field">Work source<select value={source} onChange={e => setSource(e.target.value as WorkSource)}><option value="management">Management request</option><option value="self_initiated">Self-initiated</option></select></label>
            <label className="field">Priority<select value={priority} onChange={e => setPriority(e.target.value as Priority)}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            <label className="field">Target deadline<input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)}/></label>
            <label className="field full">Project objective<textarea rows={2} value={objective} onChange={e => setObjective(e.target.value)} placeholder="What should this project achieve?"/></label>
          </div>
        </div>
      </div>}

      {step === 2 && <div className="wizard-body">
        {projectType === 'product_range' && <div className="form-section"><div className="section-heading"><div><h3>03 · Select product scope</h3><p>Choose a complete range, category, selected products or an individual pack variant.</p></div><span className="section-count">{selectedVariants.length} SELECTED</span></div>
          <div className="scope-options">{[{id:'full_range',label:'Full product range'},{id:'category',label:'One category'},{id:'selected_products',label:'Selected products'},{id:'single_variant',label:'Single pack variant'}].map(item => <button type="button" key={item.id} className={scope === item.id ? 'scope-option active' : 'scope-option'} onClick={() => {setScope(item.id); setSelectedVariants(item.id === 'full_range' ? allProductVariants.map(v => v.id) : []);}}>{item.label}</button>)}</div>
          <div className="product-picker-toolbar"><div className="product-search"><Search size={14}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products or pack sizes"/></div><select value={category} onChange={e => setCategory(e.target.value as ProductCategory | 'All')}><option>All</option><option>Bottled Drinks</option><option>Frozen Foods</option><option>Chilled Desserts</option></select></div>
          {scope === 'category' && category !== 'All' && <button type="button" className="select-category-button" onClick={() => setSelectedVariants(current => [...new Set([...current, ...allProductVariants.filter(item => item.category === category).map(item => item.id)])])}>Select all {category} pack variants</button>}
          <div className="product-category-list">{(['Bottled Drinks','Frozen Foods','Chilled Desserts'] as ProductCategory[]).filter(group => category === 'All' || category === group).map(group => {
            const rows = filteredVariants.filter(item => item.category === group);
            if (!rows.length) return null;
            const isOpen = expanded.includes(group);
            return <div className="product-group" key={group}><button type="button" className="product-group-heading" onClick={() => setExpanded(current => isOpen ? current.filter(x => x !== group) : [...current, group])}><span><b>{group}</b><small>{rows.length} pack options in view</small></span>{isOpen ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}</button>{isOpen && <div className="variant-grid">{rows.map(item => <label key={item.id} className={selectedVariants.includes(item.id) ? 'variant-option selected' : 'variant-option'}><input type="checkbox" checked={selectedVariants.includes(item.id)} onChange={() => toggleVariant(item.id)}/><span><b>{item.productName}</b><small>{item.label} · Catalogue p.{item.cataloguePage}</small>{item.packPhotoPending && <em>Pack photo pending</em>}</span></label>)}</div>}</div>;
          })}</div>
          <div className="selection-footer"><span>{selectedVariants.length} pack variants selected</span><button type="button" className="text-action" onClick={() => setSelectedVariants(allProductVariants.map(item => item.id))}>Select all 34</button><button type="button" className="text-action" onClick={() => setSelectedVariants([])}>Clear</button></div>
        </div>}
        <div className="form-section"><div className="section-heading"><div><h3>{projectType === 'product_range' ? '04' : '03'} · Required deliverables</h3><p>Select what needs to be produced. Only relevant information fields will appear next.</p></div><span className="section-count">{deliverables.length} SELECTED</span></div>
          <div className="deliverable-grid">{selectedDeliverables.map(item => <label key={item.id} className={deliverables.includes(item.id) ? 'deliverable-option selected' : 'deliverable-option'}><input type="checkbox" checked={deliverables.includes(item.id)} onChange={() => toggleDeliverable(item.id)}/><span>{item.label}</span></label>)}</div>
        </div>
        <div className="form-section"><div className="section-heading"><div><h3>Creative direction</h3><p>Optional guidance shared with the production brief.</p></div></div><div className="wizard-fields"><label className="field">Target audience<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="e.g. Retail customers, distributors"/></label><label className="field">Visual direction<input value={direction} onChange={e => setDirection(e.target.value)} placeholder="e.g. Premium, youthful, minimal"/></label></div></div>
      </div>}

      {step === 3 && <div className="wizard-body">
        {projectType === 'product_range' && <>
          {needsProductInfo && <div className="form-section"><div className="section-heading"><div><h3>05 · Product information checklist</h3><p>Mark which product facts need to be collected or verified. Unknown details remain unverified until an approved source is supplied.</p></div><span className="section-count">FACT CHECK</span></div>
            <div className="info-check-grid">{infoFields.map(item => <label key={item.id} className="info-check"><input type="checkbox" checked={informationNeeded.includes(item.id)} onChange={() => toggleInfo(item.id)}/><span>{item.label}</span><em>Needs source verification</em></label>)}</div>
            <div className="info-warning"><CircleAlert size={16}/><span>Do not invent ingredients, allergens, nutrition values, barcode, MRP, shelf life or manufacturer details. Confirm them from the actual pack or an approved company specification.</span></div>
          </div>}
          {projectType === 'product_range' && deliverables.includes('product_information') && <div className="form-section"><div className="section-heading"><div><h3>Product facts to collect</h3><p>Enter information only from an approved company source. Values entered here remain unverified until checked.</p></div><span className="section-count">SOURCE REQUIRED</span></div><div className="wizard-fields">
            {[
              ['ingredients','Ingredients list'],['allergens','Allergen declaration'],['nutrition','Nutrition facts'],['manufacturer','Manufacturer legal details'],['barcode','Barcode / GTIN'],['mrp','MRP / pricing'],['storage','Storage & handling'],['shelf_life','Shelf life / date coding'],['preparation','Preparation instructions'],['claims','Approved product claims']
            ].map(([key,label]) => <label className="field" key={key}>{label}<textarea rows={2} value={productFacts[key as keyof typeof productFacts]} onChange={e => setProductFact(key,e.target.value)} placeholder="Enter from approved pack / specification, or leave blank if missing"/></label>)}
          </div><div className="info-warning"><CircleAlert size={16}/><span>Entering a value does not make it verified. Keep the source reference and verification status with the product fact.</span></div></div>}
          {needsPackaging && <div className="form-section"><div className="section-heading"><div><h3>Packaging & label specifications</h3><p>Fields required for label design and print preparation.</p></div></div><div className="wizard-fields">
            {[
              ['material','Packaging material'],['label_width','Label width'],['label_height','Label height'],['dieline','Dieline / cutter guide'],['manufacturer','Manufacturer details'],['barcode','Barcode / GTIN'],['mrp','MRP'],['ingredients','Ingredients'],['allergens','Allergen declaration'],['nutrition','Nutrition facts'],['storage','Storage instructions']
            ].map(([key,label]) => <label className="field" key={key}>{label}<input value={packaging[key as keyof typeof packaging]} onChange={e => setPackField(key,e.target.value)} placeholder="Enter verified information or leave pending"/></label>)}
            <label className="field">Print colour<select value={packaging.print_colour} onChange={e => setPackField('print_colour',e.target.value)}><option>CMYK</option><option>RGB</option><option>To confirm</option></select></label>
            <label className="field">Resolution<select value={packaging.resolution} onChange={e => setPackField('resolution',e.target.value)}><option>300 DPI</option><option>150 DPI</option><option>To confirm</option></select></label>
            <label className="field">Required languages<input value={packaging.language} onChange={e => setPackField('language',e.target.value)}/></label>
          </div></div>}
          {needsCatalogue && <div className="form-section"><div className="section-heading"><div><h3>Catalogue specifications</h3><p>Page format, sales audience and content readiness.</p></div></div><div className="wizard-fields">
            <label className="field">Page format<select value={catalogue.format} onChange={e => setCatalogueField('format',e.target.value)}><option>A4 Portrait</option><option>A4 Landscape</option><option>Square</option><option>Custom</option></select></label>
            <label className="field">Target audience<input value={catalogue.audience} onChange={e => setCatalogueField('audience',e.target.value)}/></label>
            <label className="field">Estimated page count<input value={catalogue.page_count} onChange={e => setCatalogueField('page_count',e.target.value)} placeholder="e.g. 24"/></label>
            <label className="field">Product copy status<select value={catalogue.copy_status} onChange={e => setCatalogueField('copy_status',e.target.value)}><option>Needs review</option><option>Ready</option><option>Awaiting information</option></select></label>
            <label className="field">Product image status<select value={catalogue.image_status} onChange={e => setCatalogueField('image_status',e.target.value)}><option>Needs review</option><option>Ready</option><option>Missing images</option></select></label>
          </div></div>}
        </>}
        {projectType !== 'product_range' && <div className="form-section"><div className="section-heading"><div><h3>Project-specific information</h3><p>Fields adapt to the selected creative operation.</p></div></div>
          <div className="wizard-fields">
            {projectType === 'campaign' && <><label className="field">Campaign offer / key message<input placeholder="Offer, promotion or main message"/></label><label className="field">Campaign channels<input placeholder="Facebook, Instagram, retail, print..."/></label><label className="field">Campaign start<input type="date"/></label><label className="field">Campaign end<input type="date"/></label></>}
            {projectType === 'social_media' && <><label className="field">Platforms<input placeholder="Facebook, Instagram, TikTok..."/></label><label className="field">Content frequency<input placeholder="e.g. 3 posts per week"/></label><label className="field">Ad objective<input placeholder="Awareness, traffic, leads, sales..."/></label><label className="field">Budget reference<input placeholder="Optional budget / approval reference"/></label></>}
            {projectType === 'video' && <><label className="field">Primary format<select><option>Vertical 9:16</option><option>Square 1:1</option><option>Landscape 16:9</option><option>Multiple formats</option></select></label><label className="field">Duration<input placeholder="e.g. 30 seconds"/></label><label className="field">Footage availability<select><option>Available</option><option>Need to capture</option><option>Partially available</option></select></label><label className="field">Language / subtitles<input placeholder="Sinhala / English / Tamil"/></label></>}
            {projectType === 'event' && <><label className="field">Event date<input type="date"/></label><label className="field">Venue<input placeholder="Event location"/></label><label className="field">Audience / attendance<input placeholder="Expected audience"/></label><label className="field">Event schedule<input placeholder="Key times / run sheet"/></label></>}
            {projectType === 'graphic_design' && <><label className="field">Design format<input placeholder="Banner, poster, brochure, signage..."/></label><label className="field">Dimensions<input placeholder="Width × height and unit"/></label><label className="field">Output medium<select><option>Digital</option><option>Print</option><option>Digital + Print</option></select></label><label className="field">Brand / product<input placeholder="Related brand or product"/></label></>}
          </div>
        </div>}
        <div className="form-section"><div className="section-heading"><div><h3>Additional notes & references</h3><p>Any constraints, existing artwork, source documents or decisions.</p></div></div><label className="field full">Notes<textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add notes, required files or follow-up actions..."/></label></div>
      </div>}

      {step === 4 && <div className="wizard-body">
        <div className="review-summary"><div className="review-icon"><Sparkles size={22}/></div><div><h3>{title || 'Untitled project'}</h3><p>{selectedType.label} · {source === 'management' ? 'Management request' : 'Self-initiated'} · {priority} priority</p></div></div>
        <div className="review-grid">
          <div><small>PROJECT TYPE</small><b>{selectedType.label}</b></div><div><small>DELIVERABLES</small><b>{deliverables.length} selected</b></div>
          {projectType === 'product_range' && <><div><small>PRODUCT VARIANTS</small><b>{selectedVariants.length} of 34 selected</b></div><div><small>INFORMATION CHECKS</small><b>{informationNeeded.length} fields to verify</b></div></>}
          <div><small>DEADLINE</small><b>{dueDate || 'Not set'}</b></div><div><small>PRIORITY</small><b>{priority}</b></div>
        </div>
        <div className="review-block"><b>Selected deliverables</b><div className="review-chips">{deliverables.map(id => <span key={id}>{selectedDeliverables.find(item => item.id === id)?.label}</span>)}</div></div>
        {projectType === 'product_range' && <div className="review-block"><b>Selected product variants</b><div className="review-product-list">{allProductVariants.filter(item => selectedVariants.includes(item.id)).slice(0,12).map(item => <span key={item.id}>{item.productName} · {item.label}</span>)}{selectedVariants.length > 12 && <span>+ {selectedVariants.length - 12} more variants</span>}</div></div>}
        <div className="info-warning"><CircleAlert size={16}/><span>Project creation records the requested information and verification tasks. It does not certify that missing product facts are approved.</span></div>
      </div>}

      <footer className="wizard-footer"><div className="wizard-footer-left"><span>STEP {step} OF 4</span><span>{projectType === 'product_range' ? 'Product range template' : selectedType.label}</span></div><div className="wizard-actions">{step > 1 && <button className="button-secondary" onClick={() => setStep(step - 1)}><ArrowLeft size={14}/> Back</button>}{step < 4 ? <button className="primary" onClick={() => setStep(step + 1)} disabled={step === 1 && !title.trim() || step === 2 && (deliverables.length === 0 || projectType === 'product_range' && selectedVariants.length === 0)}>Continue <ArrowRight size={14}/></button> : <button className="primary" onClick={submit} disabled={saving || !title.trim()}>{saving ? 'Creating…' : 'Create project'} <Check size={14}/></button>}</div></footer>
    </div>
  </div>;
}
