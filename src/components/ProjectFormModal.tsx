import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, X } from "lucide-react";
import {
  DELIVERABLE_TYPES,
  PRIORITIES,
  PROJECT_STAGES,
  PROJECT_TYPES,
  type DeliverableType,
  type Priority,
  type Project,
  type ProjectDetails,
  type ProjectStage,
  type ProjectType,
} from "../types";
import {
  allProductVariants,
  type ProductCategory,
} from "../data/productCatalog";

export interface ProjectFormValues {
  name: string;
  campaignBrand: string;
  deliverableType: DeliverableType;
  projectType: ProjectType;
  projectDetails: ProjectDetails;
  brief: string;
  dueDate: string;
  priority: Priority;
  stage: ProjectStage;
}

interface ProjectFormModalProps {
  open: boolean;
  initialProject?: Project | null;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
}

const INFO_FIELDS = [
  ["ingredients", "Ingredients list"],
  ["allergens", "Allergen declaration"],
  ["nutrition", "Nutrition facts"],
  ["manufacturer", "Manufacturer details"],
  ["barcode", "Barcode / GTIN"],
  ["mrp", "MRP / pricing"],
  ["storage", "Storage & handling"],
  ["shelf_life", "Shelf life / date coding"],
  ["preparation", "Preparation instructions"],
  ["pack_dimensions", "Pack / label dimensions"],
  ["pack_photos", "Pack photos / product images"],
  ["claims", "Approved product claims"],
] as const;

const DELIVERABLE_OPTIONS: Record<ProjectType, { id: string; label: string }[]> = {
  "Product Range & Packaging Design": [
    { id: "product_catalogue", label: "Product catalogue / sales catalogue" },
    { id: "product_range_sheet", label: "Product range / category sheet" },
    { id: "packaging_label", label: "Packaging label / full wrap" },
    { id: "pack_mockup", label: "Pack mockups / 3D renders" },
    { id: "product_photography", label: "Product photography / hero visuals" },
    { id: "product_promotion", label: "Promotional banners / posters" },
    { id: "social_creatives", label: "Social media creatives" },
    { id: "paid_ad_creatives", label: "Paid advertising variations" },
    { id: "product_information", label: "Product information completion" },
    { id: "print_ready", label: "Print-ready files / editable source files" },
  ],
  "Campaign & Promotion": [
    { id: "campaign_key_visual", label: "Campaign key visual" },
    { id: "banners", label: "Promotional banners / posters" },
    { id: "social_creatives", label: "Social media posts / stories" },
    { id: "paid_ad_creatives", label: "Paid ad creative variations" },
    { id: "campaign_video", label: "Campaign video / reels" },
    { id: "retail_materials", label: "Retail / point-of-sale materials" },
  ],
  "Social Media & Paid Ads": [
    { id: "content_calendar", label: "Content calendar" },
    { id: "social_creatives", label: "Posts / stories / carousels" },
    { id: "reels", label: "Reels / short-form video" },
    { id: "paid_ad_creatives", label: "Paid ad variations" },
    { id: "captions", label: "Captions / copy / CTA" },
    { id: "performance_report", label: "Performance report" },
  ],
  "Video & Motion Production": [
    { id: "video_script", label: "Script / storyboard" },
    { id: "video_edit", label: "Video editing / final cut" },
    { id: "motion_graphics", label: "Motion graphics / titles" },
    { id: "subtitles", label: "Subtitles / captions" },
    { id: "thumbnail", label: "Thumbnail / cover design" },
    { id: "multi_format", label: "Multiple aspect-ratio exports" },
  ],
  "Event Creative Production": [
    { id: "event_key_visual", label: "Event key visual" },
    { id: "invitation", label: "Invitation / ticket" },
    { id: "stage_backdrop", label: "Stage backdrop / screen graphics" },
    { id: "banners_signage", label: "Banners / signage / standees" },
    { id: "social_creatives", label: "Event social media creatives" },
    { id: "event_video", label: "Photography / highlight video" },
  ],
  "General Graphic Design": [
    { id: "digital_design", label: "Digital graphic design" },
    { id: "print_design", label: "Print design / artwork" },
    { id: "corporate_design", label: "Corporate collateral" },
    { id: "brand_identity", label: "Brand identity / guidelines" },
    { id: "photo_editing", label: "Image editing / mockups" },
    { id: "presentation", label: "Presentation / catalogue" },
  ],
};

function defaultDeliverableType(type: ProjectType): DeliverableType {
  if (type === "Product Range & Packaging Design") return "Packaging";
  if (type === "Campaign & Promotion" || type === "Social Media & Paid Ads") return "Social";
  if (type === "Video & Motion Production") return "Video";
  return "Print";
}

function inferProjectType(project?: Project | null): ProjectType {
  if (project?.projectType) return project.projectType;
  if (project?.deliverableType === "Packaging") return "Product Range & Packaging Design";
  if (project?.deliverableType === "Social") return "Social Media & Paid Ads";
  if (project?.deliverableType === "Video") return "Video & Motion Production";
  return "General Graphic Design";
}

function emptyDetails(): ProjectDetails {
  return {
    scopeType: "full_range",
    selectedVariantIds: allProductVariants.map((item) => item.id),
    deliverables: ["product_catalogue", "packaging_label"],
    objective: "",
    targetAudience: "",
    creativeDirection: "",
    informationNeeded: ["ingredients", "allergens", "nutrition", "manufacturer", "barcode", "mrp", "storage", "shelf_life", "pack_dimensions", "pack_photos"],
    productFacts: {},
    packaging: {
      material: "", labelWidth: "", labelHeight: "", dieline: "", printColour: "CMYK",
      resolution: "300 DPI", languages: "Sinhala / English",
    },
    catalogue: {
      format: "A4 Portrait", audience: "Sales representatives", pageCount: "",
      copyStatus: "Needs review", imageStatus: "Needs review",
    },
    creativeFields: {},
  };
}

function getDefaultDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return date.toISOString().slice(0, 10);
}

const inputClass = "mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600";
const labelClass = "block text-xs font-medium text-slate-700";
const sectionClass = "rounded-lg border border-[#E7E4DC] bg-[#FCFBF9] p-4 space-y-3";
const sectionTitleClass = "text-sm font-semibold text-slate-900";
const sectionHintClass = "text-xs text-slate-500";

export function ProjectFormModal({
  open,
  initialProject,
  onClose,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState("");
  const [campaignBrand, setCampaignBrand] = useState("Surasa Lanka");
  const [deliverableType, setDeliverableType] = useState<DeliverableType>("Packaging");
  const [projectType, setProjectType] = useState<ProjectType>("Product Range & Packaging Design");
  const [brief, setBrief] = useState("");
  const [dueDate, setDueDate] = useState(getDefaultDueDate());
  const [priority, setPriority] = useState<Priority>("Medium");
  const [stage, setStage] = useState<ProjectStage>("Brief");
  const [details, setDetails] = useState<ProjectDetails>(emptyDetails());
  const [productCategory, setProductCategory] = useState<ProductCategory | "All">("All");
  const [productSearch, setProductSearch] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>(["Bottled Drinks"]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setSubmitting(false);
    if (initialProject) {
      const nextType = inferProjectType(initialProject);
      setName(initialProject.name);
      setCampaignBrand(initialProject.campaignBrand);
      setDeliverableType(initialProject.deliverableType);
      setProjectType(nextType);
      setBrief(initialProject.brief);
      setDueDate(initialProject.dueDate);
      setPriority(initialProject.priority);
      setStage(initialProject.stage);
      setDetails(initialProject.projectDetails ?? {
        ...emptyDetails(),
        scopeType: nextType === "Product Range & Packaging Design" ? "selected_products" : "single_project",
        selectedVariantIds: [],
        deliverables: [],
        informationNeeded: nextType === "Product Range & Packaging Design" ? emptyDetails().informationNeeded : [],
      });
    } else {
      setName("");
      setCampaignBrand("Surasa Lanka");
      setDeliverableType("Packaging");
      setProjectType("Product Range & Packaging Design");
      setBrief("");
      setDueDate(getDefaultDueDate());
      setPriority("Medium");
      setStage("Brief");
      setDetails(emptyDetails());
    }
    setProductCategory("All");
    setProductSearch("");
  }, [open, initialProject]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  const filteredVariants = useMemo(
    () =>
      allProductVariants.filter((item) => {
        const categoryMatch = productCategory === "All" || item.category === productCategory;
        const query = productSearch.trim().toLowerCase();
        const searchMatch =
          !query ||
          item.productName.toLowerCase().includes(query) ||
          item.label.toLowerCase().includes(query);
        return categoryMatch && searchMatch;
      }),
    [productCategory, productSearch]
  );

  if (!open) return null;

  const updateDetails = (patch: Partial<ProjectDetails>) => {
    setDetails((current) => ({ ...current, ...patch }));
  };
  const updateMap = (
    key: "packaging" | "catalogue" | "creativeFields",
    field: string,
    value: string
  ) => {
    setDetails((current) => ({
      ...current,
      [key]: { ...current[key], [field]: value },
    }));
  };
  const setProjectTypeAndDefaults = (type: ProjectType) => {
    if (type === projectType) return;
    setProjectType(type);
    setDeliverableType(defaultDeliverableType(type));
    if (type === "Product Range & Packaging Design") {
      updateDetails({
        scopeType: "full_range",
        selectedVariantIds: allProductVariants.map((item) => item.id),
        deliverables: ["product_catalogue", "packaging_label"],
      });
      setCampaignBrand("Surasa Lanka");
    } else {
      updateDetails({
        scopeType: "single_project", selectedVariantIds: [], deliverables: [],
        informationNeeded: [], productFacts: {}, packaging: {}, catalogue: {}, creativeFields: {},
      });
    }
  };
  const toggleDeliverable = (id: string) => {
    setDetails((current) => ({
      ...current,
      deliverables: current.deliverables.includes(id)
        ? current.deliverables.filter((item) => item !== id)
        : [...current.deliverables, id],
    }));
  };
  const toggleInformation = (id: string) => {
    setDetails((current) => ({
      ...current,
      informationNeeded: current.informationNeeded.includes(id)
        ? current.informationNeeded.filter((item) => item !== id)
        : [...current.informationNeeded, id],
    }));
  };
  const toggleVariant = (id: string) => {
    setDetails((current) => ({
      ...current,
      selectedVariantIds:
        current.scopeType === "single_variant"
          ? current.selectedVariantIds.includes(id) ? [] : [id]
          : current.selectedVariantIds.includes(id)
            ? current.selectedVariantIds.filter((item) => item !== id)
            : [...current.selectedVariantIds, id],
    }));
  };
  const setScope = (scopeType: ProjectDetails["scopeType"]) => {
    updateDetails({
      scopeType,
      selectedVariantIds: scopeType === "full_range" ? allProductVariants.map((item) => item.id) : [],
    });
  };
  const setCreativeField = (field: string, value: string) => updateMap("creativeFields", field, value);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    const trimmedName = name.trim();
    const trimmedBrand = campaignBrand.trim();
    if (!trimmedName) return setError("Project name is required.");
    if (!trimmedBrand) return setError("Brand or product range is required.");
    if (!dueDate) return setError("Due date is required.");
    if (details.deliverables.length === 0) return setError("Select at least one deliverable.");
    if (projectType === "Product Range & Packaging Design" && details.selectedVariantIds.length === 0) {
      return setError("Select at least one product or pack variant.");
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmedName,
        campaignBrand: trimmedBrand,
        deliverableType,
        projectType,
        projectDetails: details,
        brief: brief.trim(),
        dueDate,
        priority,
        stage,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setSubmitting(false);
    }
  };

  const isProductRange = projectType === "Product Range & Packaging Design";
  const needsPackaging = isProductRange && details.deliverables.includes("packaging_label");
  const needsCatalogue = isProductRange && details.deliverables.includes("product_catalogue");
  const needsProductFacts =
    isProductRange &&
    (details.deliverables.includes("product_information") || needsPackaging);
  const categories: ProductCategory[] = ["Bottled Drinks", "Frozen Foods", "Chilled Desserts"];
  const selectedDeliverables = DELIVERABLE_OPTIONS[projectType];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#E2DFD7] bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#E7E4DC] px-6 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-700">Dynamic Project Builder</p>
            <h2 id="project-modal-title" className="mt-1 text-lg font-semibold text-slate-900">
              {initialProject ? "Edit Project" : "Create a new project"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">Select a project type. The brief fields adapt to the work you need to deliver.</p>
          </div>
          <button type="button" disabled={submitting} onClick={onClose} aria-label="Close modal" className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
          {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{error}</div>}

          <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>01 · Project type</h3><p className={sectionHintClass}>This selection controls the fields and deliverable checklist below.</p></div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {PROJECT_TYPES.map((type) => (
                <button key={type} type="button" onClick={() => setProjectTypeAndDefaults(type)} className={`rounded-lg border p-3 text-left transition-colors ${projectType === type ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-200" : "border-[#DEDAD1] bg-white hover:border-indigo-300"}`}>
                  <span className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900">{type}{projectType === type && <CheckCircle2 size={15} className="text-indigo-700"/>}</span>
                  <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">{type === "Product Range & Packaging Design" ? "Products, pack variants, product facts, labels and catalogues." : type === "Campaign & Promotion" ? "Campaign objective, offer, channels and promotional assets." : type === "Social Media & Paid Ads" ? "Content plans, social creatives and paid ad requirements." : type === "Video & Motion Production" ? "Video brief, format, footage, editing and exports." : type === "Event Creative Production" ? "Event details, venue, schedule and event collateral." : "Corporate, digital, print and general visual design."}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>02 · Project overview</h3><p className={sectionHintClass}>Core information used for every project.</p></div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={labelClass}>Project name<input type="text" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Surasa Product Range Catalogue" className={inputClass} required/></label>
              <label className={labelClass}>Brand / product range<input type="text" maxLength={160} value={campaignBrand} onChange={(e) => setCampaignBrand(e.target.value)} placeholder="e.g. Surasa Lanka / Pearly Feeds" className={inputClass} required/></label>
              <label className={labelClass}>Production category<select value={deliverableType} onChange={(e) => setDeliverableType(e.target.value as DeliverableType)} className={inputClass}>{DELIVERABLE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
              <label className={labelClass}>Due date<input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} required/></label>
              <label className={labelClass}>Priority<select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={inputClass}>{PRIORITIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label className={labelClass}>Stage<select value={stage} onChange={(e) => setStage(e.target.value as ProjectStage)} className={inputClass}>{PROJECT_STAGES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            </div>
            <label className={labelClass}>Creative brief / additional context<textarea rows={3} maxLength={20000} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Add the request, background, constraints or notes..." className={inputClass}/></label>
          </section>

          {isProductRange && <>
            <section className={sectionClass}>
              <div className="flex items-start justify-between gap-3"><div><h3 className={sectionTitleClass}>03 · Product range scope</h3><p className={sectionHintClass}>Select the exact products and pack variants this project covers.</p></div><span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[10px] font-semibold text-indigo-800">{details.selectedVariantIds.length} / 34 selected</span></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["full_range","Full range"],["category","One category"],["selected_products","Selected products"],["single_variant","Single pack variant"],
                ].map(([value,label]) => <button key={value} type="button" onClick={() => setScope(value as ProjectDetails["scopeType"])} className={`rounded-md border px-2 py-2 text-xs font-medium ${details.scopeType === value ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-[#DEDAD1] bg-white text-slate-700"}`}>{label}</button>)}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input type="search" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Search product or pack size..." className={inputClass}/>
                <select value={productCategory} onChange={(e) => setProductCategory(e.target.value as ProductCategory | "All")} className={inputClass + " sm:max-w-[220px]"}><option value="All">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
              </div>
              {details.scopeType === "category" && productCategory !== "All" && <button type="button" onClick={() => updateDetails({selectedVariantIds:[...new Set([...details.selectedVariantIds,...allProductVariants.filter(item => item.category === productCategory).map(item => item.id)])]})} className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">Select all {productCategory} pack variants</button>}
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {categories.filter(category => productCategory === "All" || productCategory === category).map((category) => {
                  const rows = filteredVariants.filter(item => item.category === category);
                  if (!rows.length) return null;
                  const isExpanded = expandedGroups.includes(category);
                  return <div key={category} className="overflow-hidden rounded-md border border-[#E1DDD4]">
                    <button type="button" onClick={() => setExpandedGroups(current => isExpanded ? current.filter(item => item !== category) : [...current, category])} className="flex w-full items-center justify-between bg-[#F8F6F1] px-3 py-2 text-left"><span><b className="block text-xs text-slate-900">{category}</b><small className="text-[10px] text-slate-500">{rows.length} pack options</small></span>{isExpanded ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}</button>
                    {isExpanded && <div className="grid grid-cols-1 gap-2 bg-white p-2 sm:grid-cols-2">{rows.map(item => <label key={item.id} className={`flex cursor-pointer gap-2 rounded-md border p-2 ${details.selectedVariantIds.includes(item.id) ? "border-indigo-400 bg-indigo-50" : "border-[#E8E4DC]"}`}><input type="checkbox" checked={details.selectedVariantIds.includes(item.id)} onChange={() => toggleVariant(item.id)} className="mt-0.5 accent-indigo-600"/><span className="min-w-0"><b className="block text-[11px] text-slate-900">{item.productName}</b><small className="block text-[10px] text-slate-500">{item.label} · Catalogue p.{item.cataloguePage}</small>{item.packPhotoPending && <em className="mt-1 block text-[9px] not-italic text-amber-700">Pack photo pending</em>}</span></label>)}</div>}
                  </div>;
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500"><span>{details.selectedVariantIds.length} selected pack variants</span><div className="flex gap-3"><button type="button" onClick={() => updateDetails({selectedVariantIds:allProductVariants.map(item => item.id)})} className="font-medium text-indigo-700">Select all 34</button><button type="button" onClick={() => updateDetails({selectedVariantIds:[]})} className="font-medium text-slate-600">Clear</button></div></div>
            </section>
          </>}

          <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>{isProductRange ? "04" : "03"} · Required deliverables</h3><p className={sectionHintClass}>Choose the outputs for this project. The form reveals more fields only when relevant.</p></div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{selectedDeliverables.map(item => <label key={item.id} className={`flex items-start gap-2 rounded-md border p-2.5 text-xs ${details.deliverables.includes(item.id) ? "border-indigo-400 bg-indigo-50" : "border-[#E3DFD7] bg-white"}`}><input type="checkbox" checked={details.deliverables.includes(item.id)} onChange={() => toggleDeliverable(item.id)} className="mt-0.5 accent-indigo-600"/><span>{item.label}</span></label>)}</div>
          </section>

          {isProductRange && needsProductFacts && <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>05 · Product information to collect</h3><p className={sectionHintClass}>Tick the information required for selected products. Values supplied here remain unverified until checked against an approved source.</p></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{INFO_FIELDS.map(([id,label]) => <label key={id} className="flex items-start gap-2 rounded-md border border-[#E3DFD7] bg-white p-2 text-[11px]"><input type="checkbox" checked={details.informationNeeded.includes(id)} onChange={() => toggleInformation(id)} className="mt-0.5 accent-indigo-600"/><span>{label}</span></label>)}</div>
            <div className="space-y-2">{details.selectedVariantIds.map(variantId => {
              const variant = allProductVariants.find(item => item.id === variantId);
              if (!variant) return null;
              const facts = details.productFacts[variantId] ?? {};
              const suppliedCount = details.informationNeeded.filter(key => Boolean(facts[key]?.trim())).length;
              return <details key={variantId} className="rounded-md border border-[#E3DFD7] bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5">
                  <span><b className="block text-xs text-slate-900">{variant.productName}</b><small className="text-[10px] text-slate-500">{variant.label} · {variant.category}</small></span>
                  <span className="text-[10px] font-medium text-amber-700">{suppliedCount}/{details.informationNeeded.length} supplied</span>
                </summary>
                <div className="grid grid-cols-1 gap-3 border-t border-[#E7E4DC] p-3 sm:grid-cols-2">
                  {INFO_FIELDS.filter(([id]) => details.informationNeeded.includes(id)).map(([id,label]) => <label key={id} className={labelClass}>{label}<textarea rows={2} value={facts[id] ?? ""} onChange={(e) => setDetails(current => ({...current, productFacts: {...current.productFacts, [variantId]: {...(current.productFacts[variantId] ?? {}), [id]: e.target.value}}}))} placeholder="Enter from approved pack / specification, or leave blank." className={inputClass}/><span className="text-[10px] font-normal text-amber-700">{facts[id]?.trim() ? "Supplied · verification still required" : "Needs information / source verification"}</span></label>)}
                </div>
              </details>;
            })}</div>
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900"><AlertTriangle className="mr-1 inline h-3.5 w-3.5"/>Ingredients, allergens, nutrition, barcode, MRP, shelf life and manufacturer details must come from the actual pack or an approved company specification. Do not invent these facts.</div>
          </section>}

          {isProductRange && needsPackaging && <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>Packaging & label specifications</h3><p className={sectionHintClass}>Shown because Packaging Label was selected.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[
              ["material","Packaging material"],["labelWidth","Label width"],["labelHeight","Label height"],["dieline","Dieline / cutter guide"],["languages","Required languages"]
            ].map(([key,label]) => <label key={key} className={labelClass}>{label}<input value={details.packaging[key] ?? ""} onChange={(e) => updateMap("packaging",key,e.target.value)} placeholder="Enter verified value or leave pending" className={inputClass}/></label>)}</div>
            <div className="grid grid-cols-2 gap-3"><label className={labelClass}>Print colour<select value={details.packaging.printColour ?? "CMYK"} onChange={(e) => updateMap("packaging","printColour",e.target.value)} className={inputClass}><option>CMYK</option><option>RGB</option><option>To confirm</option></select></label><label className={labelClass}>Resolution<select value={details.packaging.resolution ?? "300 DPI"} onChange={(e) => updateMap("packaging","resolution",e.target.value)} className={inputClass}><option>300 DPI</option><option>150 DPI</option><option>To confirm</option></select></label></div>
          </section>}

          {isProductRange && needsCatalogue && <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>Catalogue specifications</h3><p className={sectionHintClass}>Shown because Product Catalogue was selected.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={labelClass}>Page format<select value={details.catalogue.format ?? "A4 Portrait"} onChange={(e) => updateMap("catalogue","format",e.target.value)} className={inputClass}><option>A4 Portrait</option><option>A4 Landscape</option><option>Square</option><option>Custom</option></select></label>
              <label className={labelClass}>Target audience<input value={details.catalogue.audience ?? "Sales representatives"} onChange={(e) => updateMap("catalogue","audience",e.target.value)} className={inputClass}/></label>
              <label className={labelClass}>Estimated page count<input value={details.catalogue.pageCount ?? ""} onChange={(e) => updateMap("catalogue","pageCount",e.target.value)} placeholder="e.g. 24" className={inputClass}/></label>
              <label className={labelClass}>Product copy status<select value={details.catalogue.copyStatus ?? "Needs review"} onChange={(e) => updateMap("catalogue","copyStatus",e.target.value)} className={inputClass}><option>Needs review</option><option>Ready</option><option>Awaiting information</option></select></label>
              <label className={labelClass}>Product image status<select value={details.catalogue.imageStatus ?? "Needs review"} onChange={(e) => updateMap("catalogue","imageStatus",e.target.value)} className={inputClass}><option>Needs review</option><option>Ready</option><option>Missing images</option></select></label>
            </div>
          </section>}

          {!isProductRange && <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>Project-specific information</h3><p className={sectionHintClass}>Fields change based on the selected project type.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {projectType === "Campaign & Promotion" && <>
                <label className={labelClass}>Campaign offer / key message<input value={details.creativeFields.offer ?? ""} onChange={(e) => setCreativeField("offer",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Campaign channels<input value={details.creativeFields.channels ?? ""} onChange={(e) => setCreativeField("channels",e.target.value)} placeholder="Social, retail, print..." className={inputClass}/></label>
                <label className={labelClass}>Campaign start<input type="date" value={details.creativeFields.startDate ?? ""} onChange={(e) => setCreativeField("startDate",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Campaign end<input type="date" value={details.creativeFields.endDate ?? ""} onChange={(e) => setCreativeField("endDate",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Call to action<input value={details.creativeFields.cta ?? ""} onChange={(e) => setCreativeField("cta",e.target.value)} className={inputClass}/></label>
              </>}
              {projectType === "Social Media & Paid Ads" && <>
                <label className={labelClass}>Platforms<input value={details.creativeFields.platforms ?? ""} onChange={(e) => setCreativeField("platforms",e.target.value)} placeholder="Facebook, Instagram, TikTok..." className={inputClass}/></label>
                <label className={labelClass}>Content frequency<input value={details.creativeFields.frequency ?? ""} onChange={(e) => setCreativeField("frequency",e.target.value)} placeholder="e.g. 3 posts per week" className={inputClass}/></label>
                <label className={labelClass}>Ad objective<input value={details.creativeFields.adObjective ?? ""} onChange={(e) => setCreativeField("adObjective",e.target.value)} placeholder="Awareness, traffic, leads, sales" className={inputClass}/></label>
                <label className={labelClass}>Budget reference<input value={details.creativeFields.budget ?? ""} onChange={(e) => setCreativeField("budget",e.target.value)} placeholder="Optional approved budget reference" className={inputClass}/></label>
              </>}
              {projectType === "Video & Motion Production" && <>
                <label className={labelClass}>Aspect ratio<select value={details.creativeFields.aspectRatio ?? "9:16"} onChange={(e) => setCreativeField("aspectRatio",e.target.value)} className={inputClass}><option>9:16</option><option>1:1</option><option>16:9</option><option>Multiple formats</option></select></label>
                <label className={labelClass}>Duration<input value={details.creativeFields.duration ?? ""} onChange={(e) => setCreativeField("duration",e.target.value)} placeholder="e.g. 30 seconds" className={inputClass}/></label>
                <label className={labelClass}>Footage availability<select value={details.creativeFields.footage ?? "Available"} onChange={(e) => setCreativeField("footage",e.target.value)} className={inputClass}><option>Available</option><option>Need to capture</option><option>Partially available</option></select></label>
                <label className={labelClass}>Language / subtitles<input value={details.creativeFields.languages ?? "Sinhala / English"} onChange={(e) => setCreativeField("languages",e.target.value)} className={inputClass}/></label>
              </>}
              {projectType === "Event Creative Production" && <>
                <label className={labelClass}>Event date<input type="date" value={details.creativeFields.eventDate ?? ""} onChange={(e) => setCreativeField("eventDate",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Venue<input value={details.creativeFields.venue ?? ""} onChange={(e) => setCreativeField("venue",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Expected audience<input value={details.creativeFields.audience ?? ""} onChange={(e) => setCreativeField("audience",e.target.value)} className={inputClass}/></label>
                <label className={labelClass}>Event schedule / run sheet<input value={details.creativeFields.schedule ?? ""} onChange={(e) => setCreativeField("schedule",e.target.value)} className={inputClass}/></label>
              </>}
              {projectType === "General Graphic Design" && <>
                <label className={labelClass}>Design format<input value={details.creativeFields.format ?? ""} onChange={(e) => setCreativeField("format",e.target.value)} placeholder="Banner, poster, brochure, signage..." className={inputClass}/></label>
                <label className={labelClass}>Dimensions<input value={details.creativeFields.dimensions ?? ""} onChange={(e) => setCreativeField("dimensions",e.target.value)} placeholder="Width × height and unit" className={inputClass}/></label>
                <label className={labelClass}>Output medium<select value={details.creativeFields.outputMedium ?? "Digital"} onChange={(e) => setCreativeField("outputMedium",e.target.value)} className={inputClass}><option>Digital</option><option>Print</option><option>Digital + Print</option></select></label>
                <label className={labelClass}>Related product / brand<input value={details.creativeFields.relatedBrand ?? ""} onChange={(e) => setCreativeField("relatedBrand",e.target.value)} className={inputClass}/></label>
              </>}
            </div>
          </section>}

          <section className={sectionClass}>
            <div><h3 className={sectionTitleClass}>Creative direction</h3><p className={sectionHintClass}>Shared creative guidance for the production brief.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={labelClass}>Project objective<textarea rows={2} value={details.objective} onChange={(e) => updateDetails({objective:e.target.value})} className={inputClass}/></label>
              <label className={labelClass}>Target audience<textarea rows={2} value={details.targetAudience} onChange={(e) => updateDetails({targetAudience:e.target.value})} className={inputClass}/></label>
              <label className={labelClass + " sm:col-span-2"}>Visual direction / constraints<textarea rows={2} value={details.creativeDirection} onChange={(e) => updateDetails({creativeDirection:e.target.value})} placeholder="Style, brand rules, reference notes, non-negotiable constraints..." className={inputClass}/></label>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3 border-t border-[#E7E4DC] pt-4">
            <button type="button" disabled={submitting} onClick={onClose} className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">{submitting ? "Saving..." : initialProject ? "Save Changes" : "Create Project"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
