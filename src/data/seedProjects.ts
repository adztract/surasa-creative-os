import type { Project } from "../types";

export const SEED_PROJECTS: Project[] = [
  {
    id: "sample-pearly-feeds-ice-coffee",
    name: "Pearly Feeds Ice Coffee",
    campaignBrand: "Pearly Feeds (Sample)",
    deliverableType: "Packaging",
    brief:
      "Sample packaging and preflight artwork workspace for Pearly Feeds Ice Coffee. Follow the approved label concept: deep royal blue, a caramel coffee splash, and bold high-contrast ICE COFFEE typography. Retain the original Pearly Feeds logo, exact bottle shape, and label dimensions from the supplied bottle reference. Leave the Surasa Lanka company logo off the label. Reserve space for [Approved Ingredient List], [Verified Nutrition Panel], and [Regulatory Copy Pending QA].",
    dueDate: "2026-12-18",
    priority: "High",
    stage: "In Review",
    isSample: true,
    checklist: [
      {
        id: "pf-1",
        label: "Verify wrap die-line against the bottle reference and confirm printer bleed and seam safety margin",
        completed: true,
      },
      {
        id: "pf-2",
        label: "Check CMYK + metallic bronze Pantone spot channel overprint",
        completed: true,
      },
      {
        id: "pf-3",
        label: "Confirm EAN-13 barcode quiet zone & date-coding window clear",
        completed: true,
      },
      {
        id: "pf-4",
        label: "Lock [Approved Ingredient List] & [Verified Nutrition Panel] frames",
        completed: false,
      },
      {
        id: "pf-5",
        label: "Run PDF/X-4 preflight check and outline all Sinhala/English fonts",
        completed: false,
      },
    ],
    assetLinks: [
      {
        id: "pf-asset-1",
        label: "Sleeve Mechanical & Die-Line",
        url: "https://example.com/surasa-demo/pearly-feeds-dieline-v2-1",
        version: "v2.1",
        addedAt: "2026-12-10T09:30:00.000Z",
      },
      {
        id: "pf-asset-2",
        label: "3D Can Mockup Render Set",
        url: "https://example.com/surasa-demo/pearly-feeds-renders-v1-4",
        version: "v1.4",
        addedAt: "2026-12-11T14:15:00.000Z",
      },
    ],
    reviews: [
      {
        id: "pf-rev-1",
        action: "Comment",
        author: "Studio Lead (Demo)",
        note: "Front hierarchy reads clearly at shelf distance. Keep nutrition and ingredient frames marked as placeholders until QA supplies final approved copy.",
        timestamp: "2026-12-11T15:20:00.000Z",
      },
    ],
    updatedAt: "2026-12-11T15:20:00.000Z",
  },
  {
    id: "demo-ceylon-mist-reel",
    name: "Ceylon Mist Citrus Launch Reel",
    campaignBrand: "Ceylon Mist (Demo)",
    deliverableType: "Video",
    brief:
      "Fictional 20-second 9:16 vertical social launch cutdown showcasing chilled condensation, citrus peel macro textures, and clean bilingual end-card typography. Designed for Instagram Reels and TikTok organic rollout.",
    dueDate: "2026-12-22",
    priority: "Medium",
    stage: "In Design",
    isSample: true,
    checklist: [
      {
        id: "cm-1",
        label: "Lock 6-shot storyboard and pacing at 1080x1920 (24fps)",
        completed: true,
      },
      {
        id: "cm-2",
        label: "Color grade chilled condensation plates to match brand palette",
        completed: false,
      },
      {
        id: "cm-3",
        label: "Add Sinhala and English safe-zone subtitle tracks",
        completed: false,
      },
    ],
    assetLinks: [
      {
        id: "cm-asset-1",
        label: "Rough Cut Assembly & Timecode Notes",
        url: "https://example.com/surasa-demo/ceylon-mist-cut-v1-0",
        version: "v1.0",
        addedAt: "2026-12-09T11:00:00.000Z",
      },
    ],
    reviews: [
      {
        id: "cm-rev-1",
        action: "Comment",
        author: "Brand Manager (Demo)",
        note: "Hold final audio mix until the Sinhala end-card voiceover pacing is confirmed.",
        timestamp: "2026-12-10T10:45:00.000Z",
      },
    ],
    updatedAt: "2026-12-10T10:45:00.000Z",
  },
  {
    id: "demo-kandy-harvest-catalogue",
    name: "Kandy Harvest Seasonal Trade Lookbook",
    campaignBrand: "Surasa Pantry (Demo)",
    deliverableType: "Print",
    brief:
      "Fictional 12-page A5 saddle-stitched distributor catalogue presenting seasonal gift packs and retail display trays. Warm uncoated stock simulation with crisp SKU grid alignment and placeholder wholesale pricing tables.",
    dueDate: "2026-12-29",
    priority: "Low",
    stage: "Approved",
    isSample: true,
    checklist: [
      {
        id: "kh-1",
        label: "Confirm 12-page pagination and 120gsm uncoated paper spec",
        completed: true,
      },
      {
        id: "kh-2",
        label: "Verify high-res 300dpi CMYK packshots across all spreads",
        completed: true,
      },
      {
        id: "kh-3",
        label: "Sign off digital proof with printer",
        completed: true,
      },
    ],
    assetLinks: [
      {
        id: "kh-asset-1",
        label: "Press-Ready Spreads PDF",
        url: "https://example.com/surasa-demo/kandy-harvest-print-v3-0",
        version: "v3.0",
        addedAt: "2026-12-08T16:30:00.000Z",
      },
    ],
    reviews: [
      {
        id: "kh-rev-1",
        action: "Approve",
        author: "Production Director (Demo)",
        note: "Approved for press proof dispatch.",
        timestamp: "2026-12-09T08:15:00.000Z",
      },
    ],
    updatedAt: "2026-12-09T08:15:00.000Z",
  },
];
