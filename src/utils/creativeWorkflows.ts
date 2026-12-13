import type { CreativeDiscipline, DeliverableType, Priority } from "../types";

export interface WorkflowPresetStep {
  title: string;
  description: string;
  priority: Priority;
  daysBeforeTarget: number;
}

export interface CreativeWorkflowPreset {
  id: string;
  category: CreativeDiscipline;
  label: string;
  summary: string;
  briefTemplate: string;
  steps: WorkflowPresetStep[];
}

export const CREATIVE_WORKFLOW_PRESETS: CreativeWorkflowPreset[] = [
  {
    id: "static_design",
    category: "Graphic Design",
    label: "Static Design System & Artwork",
    summary: "Concept lock, packaging/POS artwork layout, brand guardrails, and preflight handoff.",
    briefTemplate: [
      "## Design Objective",
      "Define core product SKU / visual hierarchy and display environment.",
      "",
      "## Mandatory Brand & Visual Guardrails",
      "- Brand palette, typography, and pack-shot lighting style",
      "- Required sizing / aspect ratios or die-line reference",
      "",
      "## Compliance & Copy Placeholders",
      "- Keep factual claims/ingredients as [Approved Ingredient List] and [Verified Nutrition Panel] until QA sign-off.",
    ].join("\n"),
    steps: [
      {
        title: "Concept moodboard & layout grid approval",
        description: "Align visual hierarchy, typography, and pack-shot framing with Creative Lead.",
        priority: "High",
        daysBeforeTarget: 5,
      },
      {
        title: "Master artwork composition & copy slot verification",
        description: "Place approved headlines and locked [Food-Label Placeholders] into layout.",
        priority: "High",
        daysBeforeTarget: 3,
      },
      {
        title: "Export proof & submit version to Approval Queue",
        description: "Verify bleed/color space and log HTTPS link or bounded proof for sign-off.",
        priority: "Medium",
        daysBeforeTarget: 1,
      },
    ],
  },
  {
    id: "ad_campaign",
    category: "Advertising & Promotions",
    label: "Integrated Ad Campaign",
    summary: "Key visual master, retail/OOH adaptations, promotional mechanics, and final QA.",
    briefTemplate: [
      "## Campaign Proposition & Audience",
      "Primary seasonal hook, target Sri Lankan shopper segment, and core call-to-action.",
      "",
      "## Channel & Adaptation Formats",
      "- Master Key Visual (Hero), Retail POS / Gondola / Shelf Talker, Digital Display Sizes",
      "",
      "## Offer & Compliance Guardrails",
      "- Promo dates/T&Cs: [Verified Promo Terms Pending Brand Sign-off]",
      "- Product claims: [Approved Brand Claims Only]",
    ].join("\n"),
    steps: [
      {
        title: "Campaign key visual hero master",
        description: "Develop primary key visual composition and headline lockup.",
        priority: "High",
        daysBeforeTarget: 6,
      },
      {
        title: "Retail POS & multi-format adaptation suite",
        description: "Resize master KV across print POS, OOH, and digital placements.",
        priority: "Medium",
        daysBeforeTarget: 3,
      },
      {
        title: "Campaign legal/T&C and print proof review",
        description: "Submit packaged artwork version for final internal sign-off.",
        priority: "High",
        daysBeforeTarget: 1,
      },
    ],
  },
  {
    id: "social_content",
    category: "Social & Paid Media",
    label: "Social Content & Paid Creative Kit",
    summary: "Hook variations, static/carousel/reel frames, English & Sinhala copy alignment, and export.",
    briefTemplate: [
      "## Channel Mix & Content Goal",
      "Target platforms (Instagram Reels, Facebook Feed, TikTok) and campaign objective (Awareness / Trial).",
      "",
      "## Creative Angles & Formats",
      "- Hook 1 (Visual/Product Hero) · 9:16 Vertical & 4:5 Feed",
      "- Bilingual Captioning: English & Sinhala Unicode copy tracks",
      "",
      "## Safe Zone & Claim Check",
      "- Leave top/bottom UI safe margins clear; use [Approved Product Claims Only].",
    ].join("\n"),
    steps: [
      {
        title: "Creative hook angles & bilingual EN/SI copy draft",
        description: "Draft visual hooks and English/Sinhala captions for review.",
        priority: "High",
        daysBeforeTarget: 4,
      },
      {
        title: "Produce 9:16 & 4:5 social creative variants",
        description: "Verify platform UI safe zones and crisp export compression.",
        priority: "Medium",
        daysBeforeTarget: 2,
      },
      {
        title: "Final social asset QA & version link handoff",
        description: "Submit clean asset pack link for internal approval (manual media scheduling afterward).",
        priority: "Medium",
        daysBeforeTarget: 1,
      },
    ],
  },
  {
    id: "video_production",
    category: "Video",
    label: "Video Shot & Production Checklist",
    summary: "Storyboard/shot list lock, studio shoot prep, rough cut review, color/audio finish.",
    briefTemplate: [
      "## Film / Video Concept",
      "Runtime target (e.g., 15s / 30s), narrative arc, and hero product moments.",
      "",
      "## Shot & Production Logistics",
      "- Studio / Location setup, props & pack heroes, lighting mood",
      "- Aspect ratios required (16:9 Master, 9:16 Vertical Cutdown)",
      "",
      "## Audio, Subtitles & Supers",
      "- Bilingual Sinhala/English supers & VO script status.",
    ].join("\n"),
    steps: [
      {
        title: "Lock storyboard, shot list & prop/pack prep",
        description: "Confirm shoot day shot sequence, hero packaging samples, and lighting plan.",
        priority: "High",
        daysBeforeTarget: 6,
      },
      {
        title: "Studio/location shoot & footage ingest",
        description: "Capture hero shots and back up labelled camera cards.",
        priority: "High",
        daysBeforeTarget: 4,
      },
      {
        title: "Rough cut edit, motion supers & sound mix",
        description: "Assemble primary cut plus vertical 9:16 cutdown with verified captions.",
        priority: "Medium",
        daysBeforeTarget: 2,
      },
      {
        title: "Color grade & final master export sign-off",
        description: "Submit final video version link for internal review.",
        priority: "High",
        daysBeforeTarget: 1,
      },
    ],
  },
  {
    id: "event_collateral",
    category: "Events",
    label: "Event Collateral & Wayfinding",
    summary: "Booth/backdrop large-format layout, directional signage, handouts, and print vendor dispatch.",
    briefTemplate: [
      "## Event Overview & Venue",
      "Event name, Colombo/regional venue, booth footprint, and install date.",
      "",
      "## Collateral & Large-Format Deliverables",
      "- Backdrop / Media Wall, Pull-up Banners, Sampling Counter Wrap, Flyers/Giveaways",
      "",
      "## Print & Viewing Distance Notes",
      "- Minimum legibility type scale, grommet/pocket allowances, and vendor print deadline.",
    ].join("\n"),
    steps: [
      {
        title: "Event collateral spec sheet & venue dimension check",
        description: "Confirm booth backdrop, counter wrap, and banner dimensions with vendor.",
        priority: "High",
        daysBeforeTarget: 5,
      },
      {
        title: "Large-format artwork layout & scale proof",
        description: "Design collateral with bleed/grommet safety margins verified.",
        priority: "High",
        daysBeforeTarget: 3,
      },
      {
        title: "Print house preflight & vendor dispatch approval",
        description: "Submit final large-format version link for sign-off before press.",
        priority: "High",
        daysBeforeTarget: 1,
      },
    ],
  },
];

export function getPresetsForDiscipline(
  category: CreativeDiscipline
): CreativeWorkflowPreset[] {
  return CREATIVE_WORKFLOW_PRESETS.filter((p) => p.category === category);
}

export function getPresetById(presetId: string): CreativeWorkflowPreset {
  return (
    CREATIVE_WORKFLOW_PRESETS.find((p) => p.id === presetId) ??
    CREATIVE_WORKFLOW_PRESETS[0]
  );
}

export function mapDeliverableTypeToDiscipline(
  deliverableType: DeliverableType
): CreativeDiscipline {
  switch (deliverableType) {
    case "Packaging":
    case "Print":
      return "Graphic Design";
    case "Social":
      return "Social & Paid Media";
    case "Video":
      return "Video";
    default:
      return "Graphic Design";
  }
}
