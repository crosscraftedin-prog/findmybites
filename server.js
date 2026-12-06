// server.ts
import "dotenv/config";
import express from "express";
import fs2 from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";

// api/_lib/supabaseApi.ts
import crypto6 from "crypto";
import fs from "fs";
import { createClient } from "@supabase/supabase-js";

// api/_lib/mysteryBoxApi.ts
import crypto2 from "crypto";

// src/data/mysteryBoxes.ts
var MYSTERY_BOX_DEFAULT_CITIES = ["Hyderabad"];
var MYSTERY_BOX_SEASONAL_PRESETS = {
  christmas: {
    id: "christmas",
    label: "Christmas Special Edition",
    eyebrow: "FINDMYBITES MYSTERY BOXES \xB7 CHRISTMAS SPECIAL EDITION",
    campaignHeadline: "A CHRISTMAS FULL OF SURPRISES!",
    campaignTagline: "What's inside? That's the magic of Christmas!",
    campaignSubheading: "Choose your mystery box, unwrap the magic and discover a Christmas surprise waiting just for you.",
    ctaLabel: "UNWRAP THE CHRISTMAS MAGIC",
    seasonalBannerText: "Christmas Special Edition \xB7 Use code UNWRAP100 for \u20B9100 off Mystery Boxes \u20B9799+ \xB7 Luxury sealed festive packaging",
    boxBadgeLabel: "Christmas Edition",
    enableSnowfall: true,
    enableGoldenLights: true
  },
  classic: {
    id: "classic",
    label: "Classic Year-Round Edition",
    eyebrow: "FINDMYBITES MYSTERY BOXES \xB7 HYDERABAD",
    campaignHeadline: "Don't Just Buy a Treat. Unwrap a Surprise!",
    campaignTagline: "THE BIGGER THE BOX, THE BIGGER THE SURPRISE!",
    campaignSubheading: "Beautifully sealed FindMyBites mystery boxes delivered across Hyderabad. You know what you pay and how many items you get\u2014what's inside stays 100% secret until you unwrap!",
    ctaLabel: "EXPLORE MYSTERY BOXES",
    seasonalBannerText: "Use code UNWRAP100 for \u20B9100 off Mystery Boxes \u20B9799+ \xB7 Sealed surprise boxes curated by verified FindMyBites partners",
    boxBadgeLabel: "Sealed Mystery",
    enableSnowfall: false,
    enableGoldenLights: false
  },
  valentines: {
    id: "valentines",
    label: "Valentine's Edition",
    eyebrow: "FINDMYBITES MYSTERY BOXES \xB7 VALENTINE'S SPECIAL",
    campaignHeadline: "UNWRAP A ROMANTIC SURPRISE!",
    campaignTagline: "Sealed with ribbon, love, and a sweet mystery inside.",
    campaignSubheading: "Choose your sealed Valentine mystery box, unwrap the moment together, and receive your surprise at the doorstep.",
    ctaLabel: "UNWRAP VALENTINE'S MAGIC",
    seasonalBannerText: "Valentine's Edition \xB7 Use code UNWRAP100 for \u20B9100 off Mystery Boxes \u20B9799+ \xB7 Ribbon-sealed romantic gifting",
    boxBadgeLabel: "Valentine's Edition",
    enableSnowfall: false,
    enableGoldenLights: true
  },
  diwali: {
    id: "diwali",
    label: "Diwali Festive Edition",
    eyebrow: "FINDMYBITES MYSTERY BOXES \xB7 DIWALI SPECIAL",
    campaignHeadline: "LIGHT UP THE SEASON WITH A SURPRISE!",
    campaignTagline: "Festive sealed boxes filled with celebration and wonder.",
    campaignSubheading: "Pick your festive mystery box, unwrap the surprise online, and gift a celebration box to someone special.",
    ctaLabel: "UNWRAP FESTIVE MAGIC",
    seasonalBannerText: "Diwali Festive Edition \xB7 Use code UNWRAP100 for \u20B9100 off Mystery Boxes \u20B9799+ \xB7 Luxury sealed festive gifting",
    boxBadgeLabel: "Diwali Edition",
    enableSnowfall: false,
    enableGoldenLights: true
  },
  new_year: {
    id: "new_year",
    label: "New Year Celebration Edition",
    eyebrow: "FINDMYBITES MYSTERY BOXES \xB7 NEW YEAR EDITION",
    campaignHeadline: "RING IN THE NEW YEAR WITH A SURPRISE!",
    campaignTagline: "Start the celebration with a ribbon-sealed mystery.",
    campaignSubheading: "Select your celebration mystery box, unwrap the surprise digitally, and welcome the new year in style.",
    ctaLabel: "UNWRAP NEW YEAR MAGIC",
    seasonalBannerText: "New Year Edition \xB7 Use code UNWRAP100 for \u20B9100 off Mystery Boxes \u20B9799+ \xB7 Sealed celebration packaging",
    boxBadgeLabel: "New Year Edition",
    enableSnowfall: false,
    enableGoldenLights: true
  }
};
var DEFAULT_MARKETING_CONFIG = {
  seasonalEdition: "christmas",
  campaignHeadline: MYSTERY_BOX_SEASONAL_PRESETS.christmas.campaignHeadline,
  campaignSubheading: MYSTERY_BOX_SEASONAL_PRESETS.christmas.campaignSubheading,
  campaignTagline: MYSTERY_BOX_SEASONAL_PRESETS.christmas.campaignTagline,
  seasonalBannerEnabled: true,
  seasonalBannerText: MYSTERY_BOX_SEASONAL_PRESETS.christmas.seasonalBannerText,
  corporateBulkWhatsapp: "+91 98860 00000",
  defaultDeliveryFeeInr: 79,
  freeDeliveryAboveInr: 1999,
  platformCommissionPercent: 18,
  upiHandle: "findmybites@okaxis",
  upiMerchantName: "FindMyBites Mystery Boxes",
  coupons: [
    {
      code: "UNWRAP100",
      description: "\u20B9100 off on Mystery Boxes \u20B9799 & above",
      type: "flat",
      value: 100,
      minOrderInr: 799,
      maxDiscountInr: 100,
      active: true
    },
    {
      code: "SURPRISE10",
      description: "10% off up to \u20B9250 on Celebration, Premium & Ultimate boxes",
      type: "percent",
      value: 10,
      minOrderInr: 1299,
      maxDiscountInr: 250,
      active: true
    }
  ]
};
var DEFAULT_MYSTERY_BOX_PACKAGES = [
  {
    id: "mbox-little",
    slug: "little-mystery-box",
    name: "Little Mystery Box",
    tagline: "A little box. A lot of surprises!",
    theme: "everyday",
    priceInr: 499,
    guaranteedMinValueInr: 620,
    minGoodiesCount: 4,
    description: "A charming ribbon-sealed FindMyBites mystery box delivered in Hyderabad. Exact contents stay completely secret until you complete checkout and unwrap online.",
    categoryExpectations: ["Mystery"],
    image: "preset:little",
    gallery: ["preset:little", "preset:hero"],
    stockCount: 35,
    stockCountConfigured: false,
    deliveryAvailable: true,
    deliveryCities: MYSTERY_BOX_DEFAULT_CITIES,
    estimatedDeliveryTime: "Next-Day / Scheduled Delivery (Hyderabad \xB7 Min 24 hrs)",
    deliveryFeeInr: 69,
    packagingCostInr: 45,
    estimatedDeliveryCostInr: 65,
    fulfillmentModel: "single_vendor",
    dietarySummary: "eggless",
    allergenNotice: "Prepared in kitchens that handle dairy, wheat/gluten, soy, and tree nuts.",
    storageNote: "Keep refrigerated at 4\u20138\xB0C on arrival. Best enjoyed fresh within 48 hours.",
    cancellationPolicy: "Free cancellation up to 4 hours before scheduled preparation slot. Full refund or replacement for transit damage.",
    active: true,
    featured: true,
    sortOrder: 1,
    curatedItems: [
      {
        id: "li-1",
        productName: "Belgian Dark Fudge Brownies",
        category: "Brownies",
        shortDescription: "Crinkle-top dark chocolate brownies baked in small batches.",
        quantity: 2,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 110,
        retailValueInr: 190,
        image: "preset:little",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "3 days refrigerated",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "li-2",
        productName: "Brown-Butter Sea Salt Cookies",
        category: "Cookies",
        shortDescription: "Crisp edges with a gooey chocolate-chunk center.",
        quantity: 3,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 95,
        retailValueInr: 165,
        image: "preset:little",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "5 days airtight",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "li-3",
        productName: "Madagascar Vanilla Swirl Cupcake",
        category: "Cupcakes",
        shortDescription: "Fluffy vanilla bean sponge topped with whipped buttercream.",
        quantity: 1,
        unitLabel: "cupcake",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 85,
        retailValueInr: 150,
        image: "preset:hero",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "li-4",
        productName: "Roasted Hazelnut Praline Bites",
        category: "Chocolates",
        shortDescription: "Hand-tempered dark chocolate bonbons with toasted hazelnut.",
        quantity: 2,
        unitLabel: "truffles",
        vendorId: "fmb-partner-3",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 70,
        retailValueInr: 140,
        image: "preset:hero",
        dietary: "eggless",
        allergens: ["Dairy", "Tree Nuts"],
        bestBefore: "10 days cool dry place",
        prepHours: 2,
        showVendorName: true
      }
    ]
  },
  {
    id: "mbox-happy",
    slug: "happy-treats-box",
    name: "Happy Treats Box",
    tagline: "More excitement. More surprises. More happiness!",
    theme: "everyday",
    priceInr: 799,
    guaranteedMinValueInr: 1020,
    minGoodiesCount: 5,
    description: "A generously packed ribbon-sealed FindMyBites mystery box delivered in Hyderabad, filled with curated surprises worth more than you pay\u2014revealed only after checkout.",
    categoryExpectations: ["Mystery"],
    image: "preset:happy",
    gallery: ["preset:happy", "preset:hero"],
    stockCount: 28,
    stockCountConfigured: false,
    deliveryAvailable: true,
    deliveryCities: MYSTERY_BOX_DEFAULT_CITIES,
    estimatedDeliveryTime: "Next-Day / Scheduled Delivery (Hyderabad \xB7 Min 24 hrs)",
    deliveryFeeInr: 79,
    packagingCostInr: 65,
    estimatedDeliveryCostInr: 70,
    fulfillmentModel: "central_packing",
    dietarySummary: "eggless",
    allergenNotice: "Prepared in kitchens that handle dairy, wheat/gluten, soy, and tree nuts.",
    storageNote: "Chilled-safe doorstep delivery. Refrigerate promptly upon arrival.",
    cancellationPolicy: "Free cancellation up to 4 hours before scheduled preparation slot. Full freshness and packaging guarantee.",
    active: true,
    featured: true,
    sortOrder: 2,
    curatedItems: [
      {
        id: "hp-1",
        productName: "Roasted Walnut Fudge Brownies",
        category: "Brownies",
        shortDescription: "Rich 55% dark chocolate brownies studded with toasted walnuts.",
        quantity: 3,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 165,
        retailValueInr: 285,
        image: "preset:happy",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten", "Tree Nuts"],
        bestBefore: "3 days refrigerated",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "hp-2",
        productName: "Double Chocolate Chunk Cookies",
        category: "Cookies",
        shortDescription: "Thick NYC-style soft-baked cocoa cookies with molten chips.",
        quantity: 2,
        unitLabel: "cookies",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 110,
        retailValueInr: 195,
        image: "preset:happy",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "5 days airtight",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "hp-3",
        productName: "Signature Cupcake Duo (Belgian Choco & Vanilla Rose)",
        category: "Cupcakes",
        shortDescription: "Two hand-piped gourmet cupcakes finished with floral petals.",
        quantity: 2,
        unitLabel: "cupcakes",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 145,
        retailValueInr: 260,
        image: "preset:happy",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 4,
        showVendorName: true
      },
      {
        id: "hp-4",
        productName: "Gold-Leaf Dark Ganache Truffles",
        category: "Chocolates",
        shortDescription: "Silky single-origin dark chocolate truffles dusted in Dutch cocoa.",
        quantity: 4,
        unitLabel: "truffles",
        vendorId: "fmb-partner-3",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 115,
        retailValueInr: 210,
        image: "preset:happy",
        dietary: "eggless",
        allergens: ["Dairy"],
        bestBefore: "10 days chilled",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "hp-5",
        productName: "Salted Caramel Biscoff Blondie Bite",
        category: "Surprise Treat",
        shortDescription: "Chef-curated caramelized biscuit blondie square.",
        quantity: 1,
        unitLabel: "bar",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 75,
        retailValueInr: 140,
        image: "preset:hero",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "4 days cool place",
        prepHours: 3,
        showVendorName: true
      }
    ]
  },
  {
    id: "mbox-celebration",
    slug: "celebration-box",
    name: "Celebration Box",
    tagline: "Make your special moments even more surprising!",
    theme: "birthday",
    priceInr: 1299,
    guaranteedMinValueInr: 1650,
    minGoodiesCount: 6,
    description: "An elevated, ribbon-sealed celebration mystery box delivered in Hyderabad. Crafted for birthdays, milestones, and unforgettable gifting\u2014contents stay completely secret until you unwrap.",
    categoryExpectations: ["Mystery"],
    image: "preset:celebration",
    gallery: ["preset:celebration", "preset:hero"],
    stockCount: 22,
    stockCountConfigured: false,
    deliveryAvailable: true,
    deliveryCities: MYSTERY_BOX_DEFAULT_CITIES,
    estimatedDeliveryTime: "Scheduled Delivery (Hyderabad \xB7 Next-Day or Later)",
    deliveryFeeInr: 89,
    packagingCostInr: 95,
    estimatedDeliveryCostInr: 85,
    fulfillmentModel: "central_packing",
    dietarySummary: "eggless",
    allergenNotice: "Prepared in kitchens that handle dairy, wheat/gluten, soy, and tree nuts.",
    storageNote: "Delivered chilled-safe. Keep refrigerated at 4\u20138\xB0C until ready to enjoy.",
    cancellationPolicy: "Free cancellation up to 6 hours before delivery slot. Instant replacement for any transit damage.",
    active: true,
    featured: true,
    sortOrder: 3,
    curatedItems: [
      {
        id: "cb-1",
        productName: "Berry Mascarpone Mini Celebration Cake (350g)",
        category: "Mini Cakes",
        shortDescription: "Velvety sponge layered with berry compote and whipped mascarpone.",
        quantity: 1,
        unitLabel: "mini cake",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 360,
        retailValueInr: 620,
        image: "preset:celebration",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 5,
        showVendorName: true
      },
      {
        id: "cb-2",
        productName: "Triple-Layer Pecan Fudge Brownies",
        category: "Brownies",
        shortDescription: "Intense Belgian chocolate brownies finished with roasted pecans.",
        quantity: 3,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 175,
        retailValueInr: 310,
        image: "preset:celebration",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten", "Tree Nuts"],
        bestBefore: "4 days chilled",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "cb-3",
        productName: "Berry & Dark Truffle Cupcake Trio",
        category: "Cupcakes",
        shortDescription: "Three hand-piped celebration cupcakes topped with fresh berries.",
        quantity: 3,
        unitLabel: "cupcakes",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 195,
        retailValueInr: 340,
        image: "preset:celebration",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 4,
        showVendorName: true
      },
      {
        id: "cb-4",
        productName: "Hand-Iced Artisanal Shortbread Cookies",
        category: "Cookies",
        shortDescription: "Melt-in-mouth French butter cookies glazed in royal icing.",
        quantity: 5,
        unitLabel: "cookies",
        vendorId: "fmb-partner-4",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 120,
        retailValueInr: 220,
        image: "preset:celebration",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "7 days airtight",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "cb-5",
        productName: "Artisan Bonbon Assortment (6 pcs)",
        category: "Chocolates",
        shortDescription: "Hand-painted pralines in raspberry, espresso, and hazelnut.",
        quantity: 6,
        unitLabel: "bonbons",
        vendorId: "fmb-partner-3",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 155,
        retailValueInr: 280,
        image: "preset:celebration",
        dietary: "eggless",
        allergens: ["Dairy", "Tree Nuts"],
        bestBefore: "12 days cool place",
        prepHours: 2,
        showVendorName: true
      }
    ]
  },
  {
    id: "mbox-premium",
    slug: "premium-surprise-box",
    name: "Premium Surprise Box",
    tagline: "An extraordinary surprise awaits inside!",
    theme: "everyday",
    priceInr: 1999,
    guaranteedMinValueInr: 2550,
    minGoodiesCount: 6,
    description: "A luxurious linen-wrapped FindMyBites mystery hamper delivered in Hyderabad. Every ribbon-sealed box guarantees high-value curated surprises\u2014kept strictly secret until your digital unboxing.",
    categoryExpectations: ["Mystery"],
    image: "preset:premium",
    gallery: ["preset:premium", "preset:hero"],
    stockCount: 16,
    stockCountConfigured: false,
    deliveryAvailable: true,
    deliveryCities: MYSTERY_BOX_DEFAULT_CITIES,
    estimatedDeliveryTime: "Scheduled Delivery (Hyderabad \xB7 Min 24 hrs advance)",
    deliveryFeeInr: 0,
    packagingCostInr: 165,
    estimatedDeliveryCostInr: 110,
    fulfillmentModel: "central_packing",
    dietarySummary: "eggless",
    allergenNotice: "Prepared in kitchens that handle dairy, wheat/gluten, soy, and tree nuts.",
    storageNote: "Delivered in insulated cool-pack hampers. Refrigerate promptly on arrival.",
    cancellationPolicy: "Free cancellation up to 8 hours prior to delivery window. Free doorstep delivery included.",
    active: true,
    featured: true,
    sortOrder: 4,
    curatedItems: [
      {
        id: "pm-1",
        productName: "Belgian 64% Dark Ganache Celebration Cake (500g)",
        category: "Celebration Cakes",
        shortDescription: "Silky dark chocolate ganache cake garnished with gold leaf and berries.",
        quantity: 1,
        unitLabel: "cake",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 560,
        retailValueInr: 950,
        image: "preset:premium",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 6,
        showVendorName: true
      },
      {
        id: "pm-2",
        productName: "Pistachio \xC9clair & Raspberry Mille-Feuille Duo",
        category: "Pastries",
        shortDescription: "Crisp choux pastry & puff layers filled with roasted pistachio cr\xE8me.",
        quantity: 2,
        unitLabel: "pastries",
        vendorId: "fmb-partner-4",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 250,
        retailValueInr: 440,
        image: "preset:premium",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten", "Tree Nuts"],
        bestBefore: "24 hours chilled",
        prepHours: 5,
        showVendorName: true
      },
      {
        id: "pm-3",
        productName: "Salted Caramel Tartlet & Fudge Brownie Pair",
        category: "Brownies & Tarts",
        shortDescription: "Buttery chocolate pastry shell with sea-salt caramel plus fudgy brownie.",
        quantity: 2,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 210,
        retailValueInr: 360,
        image: "preset:premium",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "3 days chilled",
        prepHours: 4,
        showVendorName: true
      },
      {
        id: "pm-4",
        productName: "Gourmet Belgian Cookie Trio",
        category: "Cookies",
        shortDescription: "Dark cocoa chunk, brown-butter oat, and roasted almond cookies.",
        quantity: 4,
        unitLabel: "cookies",
        vendorId: "fmb-partner-4",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 165,
        retailValueInr: 290,
        image: "preset:premium",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten", "Tree Nuts"],
        bestBefore: "6 days airtight",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "pm-5",
        productName: "Artisan Signature Praline Box (9 pcs)",
        category: "Chocolates",
        shortDescription: "Luxury dark & milk chocolate pralines in a rigid keepsake tray.",
        quantity: 9,
        unitLabel: "pralines",
        vendorId: "fmb-partner-3",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 235,
        retailValueInr: 420,
        image: "preset:premium",
        dietary: "eggless",
        allergens: ["Dairy", "Tree Nuts"],
        bestBefore: "14 days cool dry place",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "pm-6",
        productName: "Artisan Scented Soy Dessert Candle (Gift Surprise)",
        category: "Gift Surprise",
        shortDescription: "Hand-poured vanilla bean & roasted espresso mini keepsake candle.",
        quantity: 1,
        unitLabel: "gift item",
        vendorId: "fmb-partner-5",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 130,
        retailValueInr: 250,
        image: "preset:premium",
        dietary: "veg",
        allergens: [],
        bestBefore: "Non-perishable keepsake",
        prepHours: 1,
        showVendorName: true
      }
    ]
  },
  {
    id: "mbox-ultimate",
    slug: "ultimate-mystery-box",
    name: "Ultimate Mystery Box",
    tagline: "The ultimate mystery. The ultimate unboxing experience!",
    theme: "anniversary",
    priceInr: 2999,
    guaranteedMinValueInr: 3850,
    minGoodiesCount: 7,
    description: "Our grandest ribbon-sealed keepsake mystery trunk delivered in Hyderabad. Maximum items, maximum guaranteed value, and pure surprise excitement from the moment you unwrap.",
    categoryExpectations: ["Mystery"],
    image: "preset:ultimate",
    gallery: ["preset:ultimate", "preset:hero"],
    stockCount: 10,
    stockCountConfigured: false,
    deliveryAvailable: true,
    deliveryCities: MYSTERY_BOX_DEFAULT_CITIES,
    estimatedDeliveryTime: "Priority Scheduled Delivery (Hyderabad \xB7 Min 24 hrs advance)",
    deliveryFeeInr: 0,
    packagingCostInr: 290,
    estimatedDeliveryCostInr: 145,
    fulfillmentModel: "fulfillment_partner",
    dietarySummary: "eggless",
    allergenNotice: "Prepared in kitchens that handle dairy, wheat/gluten, soy, and tree nuts.",
    storageNote: "Priority white-glove chilled delivery included. Refrigerate perishable surprises upon receipt.",
    cancellationPolicy: "Free cancellation up to 12 hours before delivery slot. Priority concierge support included.",
    active: true,
    featured: true,
    sortOrder: 5,
    curatedItems: [
      {
        id: "ul-1",
        productName: "Designer Floral Gold-Leaf Celebration Cake (750g)",
        category: "Designer Cakes",
        shortDescription: "Two-layer artisanal celebration cake adorned with buttercream florals and edible gold.",
        quantity: 1,
        unitLabel: "designer cake",
        vendorId: "fmb-partner-2",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 860,
        retailValueInr: 1450,
        image: "preset:ultimate",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 8,
        showVendorName: true
      },
      {
        id: "ul-2",
        productName: "French Pastel Macaron Collection (8 pcs)",
        category: "Luxury Desserts",
        shortDescription: "Rose lychee, salted pistachio, lavender honey, and dark ganache macarons.",
        quantity: 8,
        unitLabel: "macarons",
        vendorId: "fmb-partner-4",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 390,
        retailValueInr: 680,
        image: "preset:ultimate",
        dietary: "eggless",
        allergens: ["Dairy", "Tree Nuts"],
        bestBefore: "4 days chilled",
        prepHours: 5,
        showVendorName: true
      },
      {
        id: "ul-3",
        productName: "Gourmet Pecan & Hazelnut Fudge Brownies",
        category: "Brownies",
        shortDescription: "Dense Valrhona-style dark chocolate brownies loaded with roasted nuts.",
        quantity: 4,
        unitLabel: "pcs",
        vendorId: "fmb-partner-1",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 230,
        retailValueInr: 410,
        image: "preset:ultimate",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten", "Tree Nuts"],
        bestBefore: "4 days chilled",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "ul-4",
        productName: "Gold-Leaf French Butter Shortbread Cookies",
        category: "Cookies",
        shortDescription: "Crisp cultured-butter sable cookies brushed with edible gold flake.",
        quantity: 6,
        unitLabel: "cookies",
        vendorId: "fmb-partner-4",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 190,
        retailValueInr: 340,
        image: "preset:ultimate",
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "7 days airtight",
        prepHours: 3,
        showVendorName: true
      },
      {
        id: "ul-5",
        productName: "Grand Master Chocolatier Truffle Assortment (12 pcs)",
        category: "Chocolates",
        shortDescription: "Twelve signature hand-molded pralines & ganache domes.",
        quantity: 12,
        unitLabel: "chocolates",
        vendorId: "fmb-partner-3",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 340,
        retailValueInr: 620,
        image: "preset:ultimate",
        dietary: "eggless",
        allergens: ["Dairy", "Tree Nuts"],
        bestBefore: "14 days cool place",
        prepHours: 2,
        showVendorName: true
      },
      {
        id: "ul-6",
        productName: "Gold-Trim Ceramic Cake Server & Keepsake Trunk",
        category: "Special Gift Item",
        shortDescription: "Reusable satin-ribbon velvet keepsake trunk with brushed brass dessert server.",
        quantity: 1,
        unitLabel: "keepsake set",
        vendorId: "fmb-partner-5",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 210,
        retailValueInr: 420,
        image: "preset:ultimate",
        dietary: "veg",
        allergens: [],
        bestBefore: "Non-perishable keepsake",
        prepHours: 1,
        showVendorName: true
      },
      {
        id: "ul-7",
        productName: "Wax-Sealed Personalised Greeting Card",
        category: "Greeting Card",
        shortDescription: "Heavy cotton stationery printed with your custom message and gold wax seal.",
        quantity: 1,
        unitLabel: "card",
        vendorId: "fmb-partner-5",
        vendorName: "Curated by FindMyBites",
        vendorContributionCostInr: 45,
        retailValueInr: 120,
        image: "preset:ultimate",
        dietary: "veg",
        allergens: [],
        bestBefore: "Keepsake",
        prepHours: 1,
        showVendorName: false
      }
    ]
  }
];

// api/_lib/mysteryBoxApi.ts
async function verifyMysteryBoxOrderFromRazorpayWebhook(supabase, mediaBucket, orderId, razorpayPaymentRef, paidAmountInr) {
  return withMysteryBoxLock(async () => {
    const [{ data: orderRow, error: orderErr }, packages] = await Promise.all([
      supabase.from("mystery_box_orders").select("payload").eq("id", orderId).maybeSingle(),
      loadPackagesFromTable(supabase, mediaBucket)
    ]);
    if (orderErr || !orderRow?.payload) return false;
    const order = orderRow.payload;
    if (order.paymentStatus === "verified") return true;
    if (order.paymentStatus === "refunded" || order.deliveryStatus === "cancelled") return false;
    if (paidAmountInr > 0 && paidAmountInr + 0.5 < order.totalPaidInr) return false;
    const pkgIdx = packages.findIndex((p) => p.id === order.packageId);
    if (pkgIdx !== -1 && packages[pkgIdx].stockCount > 0) {
      packages[pkgIdx] = {
        ...packages[pkgIdx],
        stockCount: Math.max(0, packages[pkgIdx].stockCount - 1),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await savePackagesToTable(supabase, packages);
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updatedOrder = {
      ...order,
      paymentStatus: "verified",
      paymentMethod: "razorpay",
      paymentProviderRef: razorpayPaymentRef || order.id,
      verifiedAt: nowIso,
      deliveryStatus: "confirmed",
      updatedAt: nowIso
    };
    const { error: upsertErr } = await supabase.from("mystery_box_orders").upsert(
      {
        id: updatedOrder.id,
        user_id: updatedOrder.userId || "guest",
        package_id: updatedOrder.packageId || "",
        payment_status: updatedOrder.paymentStatus,
        delivery_status: updatedOrder.deliveryStatus,
        payload: updatedOrder,
        created_at: updatedOrder.createdAt || nowIso,
        updated_at: nowIso
      },
      { onConflict: "id" }
    );
    if (upsertErr) {
      throw new Error(`Failed to save verified Mystery Box order: ${upsertErr.message}`);
    }
    return true;
  });
}
function sanitizeSafeImageRef(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("preset:") || trimmed.startsWith("/") || /^https:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return fallback;
}
var PACKAGES_OBJECT = "mystery-boxes/packages.json";
var MARKETING_OBJECT = "mystery-boxes/marketing.json";
var VALID_THEMES = /* @__PURE__ */ new Set([
  "everyday",
  "christmas",
  "birthday",
  "chocolate",
  "brownie",
  "valentines",
  "kids",
  "anniversary",
  "corporate",
  "festival"
]);
var VALID_FULFILLMENT = /* @__PURE__ */ new Set([
  "single_vendor",
  "central_packing",
  "fulfillment_partner"
]);
var VALID_DELIVERY_STATUS = /* @__PURE__ */ new Set([
  "payment_pending",
  "confirmed",
  "vendor_preparing",
  "packing",
  "dispatched",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "refunded"
]);
var writeChain = Promise.resolve();
async function withMysteryBoxLock(task) {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const prev = writeChain;
  writeChain = prev.then(() => gate);
  await prev;
  try {
    return await task();
  } finally {
    release();
  }
}
function clampStr(val, min, max, fallback = "") {
  const s = typeof val === "string" ? val.trim() : "";
  if (s.length < min) return fallback;
  return s.slice(0, max);
}
function sanitizeId(val, prefix = "mb") {
  const raw = typeof val === "string" ? val.trim().toLowerCase() : "";
  const cleaned = raw.replace(/[^a-z0-9_-]/g, "").slice(0, 64);
  if (cleaned.length >= 3) return cleaned;
  return `${prefix}-${crypto2.randomBytes(5).toString("hex")}`;
}
function sanitizeSlug(val) {
  const raw = typeof val === "string" ? val.trim().toLowerCase() : "";
  const slug = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return slug || `mystery-box-${Date.now().toString(36)}`;
}
var devEphemeralSecret = null;
function getSigningSecret() {
  const configured = (process.env.MYSTERY_BOX_SIGNING_SECRET || "").trim();
  if (configured) return configured;
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  if (isProd) {
    throw new Error(
      "MYSTERY_BOX_SIGNING_SECRET is required in production. Set a strong random secret in your environment variables."
    );
  }
  if (!devEphemeralSecret) {
    devEphemeralSecret = crypto2.randomBytes(32).toString("hex");
  }
  return devEphemeralSecret;
}
function createPaymentSessionToken(orderId, userId, amountInr) {
  const exp = Date.now() + 30 * 60 * 1e3;
  const payload = `${orderId}|${userId}|${Math.round(amountInr)}|${exp}`;
  const sig = crypto2.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
  return Buffer.from(`${payload}|${sig}`, "utf8").toString("base64url");
}
function verifyPaymentSessionToken(token, expectedOrderId, expectedUserId, expectedAmountInr) {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split("|");
    if (parts.length !== 5) return false;
    const [orderId, userId, amountStr, expStr, providedSig] = parts;
    if (orderId !== expectedOrderId || userId !== expectedUserId) return false;
    if (Number(amountStr) !== Math.round(expectedAmountInr)) return false;
    if (Date.now() > Number(expStr)) return false;
    const payload = `${orderId}|${userId}|${amountStr}|${expStr}`;
    const expectedSig = crypto2.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
    const a = Buffer.from(providedSig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    if (a.length !== b.length) return false;
    return crypto2.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
async function readJsonFromBucket(supabase, bucket, objectPath, fallback) {
  try {
    const { data, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error || !data) return fallback;
    const text = await data.text();
    if (!text.trim()) return fallback;
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}
var packagesMigrationChecked = false;
var marketingMigrationChecked = false;
var warnedPackagesPermission = false;
var warnedMarketingPermission = false;
function isTablePermissionDenied(err) {
  if (!err) return false;
  return err.code === "42501" || /permission denied/i.test(String(err.message || ""));
}
var PRIVATE_TABLE_GRANT_HINT = "Run `GRANT ALL ON TABLE public.mystery_box_packages, public.mystery_box_marketing, public.admin_audit_logs TO service_role;` in Supabase SQL Editor and ensure SUPABASE_SERVICE_ROLE_KEY is set to your service_role / secret key.";
async function loadPackagesFromTable(supabase, mediaBucket) {
  const { data, error } = await supabase.from("mystery_box_packages").select("id, payload");
  if (error) {
    if (isTablePermissionDenied(error)) {
      if (!warnedPackagesPermission) {
        warnedPackagesPermission = true;
        console.warn(
          `[MysteryBox] Permission denied reading public.mystery_box_packages (${error.message}). Falling back to default packages. ${PRIVATE_TABLE_GRANT_HINT}`
        );
      }
      return DEFAULT_MYSTERY_BOX_PACKAGES;
    }
    throw new Error(`Failed to load Mystery Box packages: ${error.message}`);
  }
  const fromTable = (data || []).map((row) => row.payload).filter((p) => Boolean(p && typeof p === "object" && p.id));
  if (fromTable.length > 0) {
    packagesMigrationChecked = true;
    return fromTable.sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99));
  }
  if (!packagesMigrationChecked) {
    packagesMigrationChecked = true;
    const legacy = await readJsonFromBucket(
      supabase,
      mediaBucket,
      PACKAGES_OBJECT,
      {}
    );
    if (Array.isArray(legacy.packages) && legacy.packages.length > 0) {
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const rows = legacy.packages.filter((p) => Boolean(p && typeof p === "object" && p.id)).map((p) => ({
        id: p.id,
        payload: p,
        updated_at: p.updatedAt || nowIso
      }));
      if (rows.length > 0) {
        const { error: importErr } = await supabase.from("mystery_box_packages").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
        if (importErr) {
          console.warn("[MysteryBox packages legacy import warning]:", importErr.message);
        } else {
          return rows.map((r) => r.payload).sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99));
        }
      }
    }
  }
  return DEFAULT_MYSTERY_BOX_PACKAGES;
}
async function savePackagesToTable(supabase, packages) {
  packagesMigrationChecked = true;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const keepIds = /* @__PURE__ */ new Set();
  if (packages.length > 0) {
    const rows = packages.map((pkg) => {
      keepIds.add(pkg.id);
      return {
        id: pkg.id,
        payload: { ...pkg, updatedAt: pkg.updatedAt || nowIso },
        updated_at: nowIso
      };
    });
    const { error } = await supabase.from("mystery_box_packages").upsert(rows, { onConflict: "id" });
    if (error) {
      if (isTablePermissionDenied(error)) {
        throw new Error(
          `Permission denied saving public.mystery_box_packages. ${PRIVATE_TABLE_GRANT_HINT}`
        );
      }
      throw new Error(`Failed to save Mystery Box packages: ${error.message}`);
    }
  }
  const { data: existingRows, error: listErr } = await supabase.from("mystery_box_packages").select("id");
  if (listErr) {
    throw new Error(`Failed to sync Mystery Box packages: ${listErr.message}`);
  }
  const staleIds = (existingRows || []).map((r) => String(r.id || "")).filter((id) => id && !keepIds.has(id));
  if (staleIds.length > 0) {
    const { error: delErr } = await supabase.from("mystery_box_packages").delete().in("id", staleIds);
    if (delErr) {
      throw new Error(`Failed to remove deleted Mystery Box packages: ${delErr.message}`);
    }
  }
}
var SPOILER_WORD_RE = /\b(brownie|brownies|cookie|cookies|cupcake|cupcakes|cake|cakes|chocolate|chocolates|pastry|pastries|macaron|macarons|truffle|truffles|praline|pralines|blondie|tartlet|bonbon|bonbons)\b/i;
var LEGACY_PUBLIC_TAGLINES = /* @__PURE__ */ new Set([
  "a delightful little surprise.",
  "more goodies, more happiness.",
  "a grand celebration in a box.",
  "luxury treats & surprises.",
  "the ultimate bakery surprise experience."
]);
var PUBLIC_CATEGORY_LEAK_RE = /\b(bakery|goodies|same[- ]day)\b/i;
function stripPublicPackageSecrets(pkg) {
  const {
    curatedItems: _hiddenItems,
    packagingCostInr: _hiddenPackagingCost,
    estimatedDeliveryCostInr: _hiddenDeliveryCost,
    ...publicPkg
  } = pkg;
  const seededMatch = DEFAULT_MYSTERY_BOX_PACKAGES.find((d) => d.id === pkg.id);
  const rawTagline = (publicPkg.tagline || "").trim();
  const isLegacyTagline = LEGACY_PUBLIC_TAGLINES.has(rawTagline.toLowerCase());
  const safeTagline = isLegacyTagline || SPOILER_WORD_RE.test(rawTagline) ? seededMatch?.tagline || "Unwrap the surprise!" : rawTagline;
  const safeDescription = SPOILER_WORD_RE.test(publicPkg.description || "") || PUBLIC_CATEGORY_LEAK_RE.test(publicPkg.description || "") ? seededMatch?.description || "A beautifully sealed FindMyBites mystery box delivered in Hyderabad. Exact items stay 100% secret until you complete checkout and unwrap online." : publicPkg.description;
  const safeAllergenNotice = SPOILER_WORD_RE.test(publicPkg.allergenNotice || "") ? seededMatch?.allergenNotice || "Prepared in artisan kitchens that handle wheat (gluten), dairy, soy, and tree nuts. Select 100% Eggless / Veg at checkout if required." : publicPkg.allergenNotice;
  const safeStorageNote = SPOILER_WORD_RE.test(publicPkg.storageNote || "") ? seededMatch?.storageNote || "Store in a cool, dry place or refrigerate chilled items upon delivery. Best enjoyed within 48 hours." : publicPkg.storageNote;
  const safeDeliveryTime = /same[- ]day/i.test(publicPkg.estimatedDeliveryTime || "") || !(publicPkg.estimatedDeliveryTime || "").toLowerCase().includes("hyderabad") ? seededMatch?.estimatedDeliveryTime || "Next-Day / Scheduled Delivery (Hyderabad \xB7 Min 24 hrs)" : publicPkg.estimatedDeliveryTime;
  const safeTheme = publicPkg.theme === "chocolate" || publicPkg.theme === "brownie" ? "everyday" : publicPkg.theme;
  return {
    ...publicPkg,
    theme: safeTheme,
    tagline: safeTagline,
    description: safeDescription,
    allergenNotice: safeAllergenNotice,
    storageNote: safeStorageNote,
    deliveryCities: ["Hyderabad"],
    estimatedDeliveryTime: safeDeliveryTime,
    categoryExpectations: ["Mystery"]
  };
}
var VALID_SEASONAL_EDITIONS = /* @__PURE__ */ new Set([
  "christmas",
  "classic",
  "valentines",
  "diwali",
  "new_year"
]);
var LEGACY_NON_CHRISTMAS_HEADLINES = /* @__PURE__ */ new Set([
  "don't just buy a treat. unwrap a surprise!"
]);
var LEGACY_NON_CHRISTMAS_TAGLINES = /* @__PURE__ */ new Set([
  "the bigger the box, the bigger the surprise!"
]);
function normalizeSeasonalEdition(raw) {
  if (typeof raw === "string" && VALID_SEASONAL_EDITIONS.has(raw)) {
    return raw;
  }
  return "christmas";
}
function sanitizePublicMarketing(marketing) {
  const edition = normalizeSeasonalEdition(marketing.seasonalEdition);
  const preset = MYSTERY_BOX_SEASONAL_PRESETS[edition];
  const rawHeadline = (marketing.campaignHeadline || "").trim();
  const rawTagline = (marketing.campaignTagline || "").trim();
  const rawSubheading = (marketing.campaignSubheading || "").trim();
  const rawBanner = (marketing.seasonalBannerText || "").trim();
  const shouldUpgradeHeadline = SPOILER_WORD_RE.test(rawHeadline) || edition === "christmas" && LEGACY_NON_CHRISTMAS_HEADLINES.has(rawHeadline.toLowerCase());
  const shouldUpgradeTagline = SPOILER_WORD_RE.test(rawTagline) || edition === "christmas" && LEGACY_NON_CHRISTMAS_TAGLINES.has(rawTagline.toLowerCase());
  const shouldUpgradeSubheading = SPOILER_WORD_RE.test(rawSubheading) || edition === "christmas" && rawSubheading.toLowerCase().includes("bakery & goodies");
  const shouldUpgradeBanner = SPOILER_WORD_RE.test(rawBanner) || edition === "christmas" && rawBanner.toLowerCase().startsWith("use code unwrap100");
  const { platformCommissionPercent: _hiddenCommission, ...publicMarketing } = marketing;
  return {
    ...publicMarketing,
    seasonalEdition: edition,
    campaignHeadline: shouldUpgradeHeadline ? preset.campaignHeadline : rawHeadline || preset.campaignHeadline,
    campaignTagline: shouldUpgradeTagline ? preset.campaignTagline : rawTagline || preset.campaignTagline,
    campaignSubheading: shouldUpgradeSubheading ? preset.campaignSubheading : rawSubheading || preset.campaignSubheading,
    seasonalBannerText: shouldUpgradeBanner ? preset.seasonalBannerText : rawBanner,
    coupons: marketing.coupons.filter((c) => c.active)
  };
}
function stripOrderForCustomer(order) {
  const base = {
    ...order,
    vendorCostTotalInr: void 0,
    packagingCostInr: void 0,
    deliveryExpenseInr: void 0,
    platformCommissionInr: void 0,
    netProfitInr: void 0,
    contentsAuditLog: void 0,
    vendorFulfillments: void 0
  };
  if (order.paymentStatus !== "verified") {
    base.assignedItems = void 0;
    base.assignedTotalRetailValueInr = void 0;
  } else if (Array.isArray(order.assignedItems)) {
    base.assignedItems = order.assignedItems.map((item) => {
      const { vendorContributionCostInr: _hiddenCost, ...safeItem } = item;
      return safeItem;
    });
  }
  return base;
}
function reserveCuratedItemsForOrder(pkg, dietaryPreference) {
  const pool = Array.isArray(pkg.curatedItems) ? pkg.curatedItems : [];
  let primary = pool.filter((item) => !item.isBackupAlternative);
  const backups = pool.filter((item) => item.isBackupAlternative);
  if (dietaryPreference === "eggless_only") {
    const filteredPrimary = primary.filter(
      (i) => i.dietary === "eggless" || i.dietary === "veg"
    );
    const filteredBackups = backups.filter(
      (i) => i.dietary === "eggless" || i.dietary === "veg"
    );
    if (filteredPrimary.length > 0) {
      primary = filteredPrimary;
    }
    if (primary.length < pkg.minGoodiesCount && filteredBackups.length > 0) {
      primary = [...primary, ...filteredBackups];
    }
  }
  let selected = primary.length > 0 ? [...primary] : [...pool];
  let retailTotal = selected.reduce((sum, item) => sum + Math.max(0, item.retailValueInr), 0);
  if (retailTotal < pkg.guaranteedMinValueInr && backups.length > 0) {
    for (const backup of backups) {
      if (selected.some((s) => s.id === backup.id)) continue;
      selected.push(backup);
      retailTotal += Math.max(0, backup.retailValueInr);
      if (retailTotal >= pkg.guaranteedMinValueInr) break;
    }
  }
  if (selected.length === 0) {
    selected = [
      {
        id: "fallback-curated-1",
        productName: `${pkg.name} Chef's Curated Bakery Assortment`,
        category: "Bakery Goodies",
        shortDescription: "Freshly baked brownies, cookies, cupcakes, and handmade chocolates.",
        quantity: Math.max(4, pkg.minGoodiesCount),
        unitLabel: "assorted goodies",
        vendorId: "fmb-central",
        vendorName: "FindMyBites Curated Kitchen",
        vendorContributionCostInr: Math.round(pkg.priceInr * 0.52),
        retailValueInr: Math.max(pkg.guaranteedMinValueInr, pkg.priceInr),
        image: pkg.image,
        dietary: "eggless",
        allergens: ["Dairy", "Gluten"],
        bestBefore: "48 hours chilled",
        prepHours: 4,
        showVendorName: true
      }
    ];
  }
  const assignedItems = selected.map((item) => ({
    id: item.id,
    productName: item.productName,
    category: item.category,
    shortDescription: item.shortDescription,
    quantity: Math.max(1, Math.round(item.quantity || 1)),
    unitLabel: item.unitLabel || "pcs",
    vendorId: item.vendorId || "fmb-central",
    vendorName: item.vendorName || "FindMyBites Partner Baker",
    showVendorName: item.showVendorName !== false,
    image: item.image || pkg.image,
    dietary: item.dietary || "eggless",
    allergens: Array.isArray(item.allergens) ? item.allergens : [],
    bestBefore: item.bestBefore || "48 hours chilled",
    vendorContributionCostInr: Math.max(0, Math.round(item.vendorContributionCostInr || 0)),
    retailValueInr: Math.max(0, Math.round(item.retailValueInr || 0))
  }));
  const totalRetailValueInr = Math.max(
    pkg.guaranteedMinValueInr,
    assignedItems.reduce((sum, i) => sum + i.retailValueInr, 0)
  );
  const totalVendorCostInr = assignedItems.reduce(
    (sum, i) => sum + i.vendorContributionCostInr,
    0
  );
  const byVendor = /* @__PURE__ */ new Map();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  for (const item of assignedItems) {
    const existing = byVendor.get(item.vendorId);
    if (existing) {
      existing.itemNames.push(`${item.productName} (${item.quantity} ${item.unitLabel})`);
      existing.totalVendorCostInr += item.vendorContributionCostInr;
    } else {
      byVendor.set(item.vendorId, {
        vendorId: item.vendorId,
        vendorName: item.vendorName,
        itemNames: [`${item.productName} (${item.quantity} ${item.unitLabel})`],
        totalVendorCostInr: item.vendorContributionCostInr,
        status: "assigned",
        payoutStatus: "pending",
        updatedAt: nowIso
      });
    }
  }
  return {
    assignedItems,
    totalRetailValueInr,
    totalVendorCostInr,
    vendorFulfillments: Array.from(byVendor.values())
  };
}
function evaluateCoupon(coupons, codeRaw, packagePriceInr) {
  const code = typeof codeRaw === "string" ? codeRaw.trim().toUpperCase() : "";
  if (!code) return { coupon: null, discountInr: 0 };
  const found = coupons.find((c) => c.active && c.code.toUpperCase() === code);
  if (!found) {
    return { coupon: null, discountInr: 0, error: "Invalid or inactive promo code." };
  }
  if (found.expiresAt && Date.now() > new Date(found.expiresAt).getTime()) {
    return { coupon: null, discountInr: 0, error: "This promo code has expired." };
  }
  if (packagePriceInr < found.minOrderInr) {
    return {
      coupon: null,
      discountInr: 0,
      error: `Valid on Mystery Boxes \u20B9${found.minOrderInr} and above.`
    };
  }
  const rawDiscount = found.type === "percent" ? Math.round(packagePriceInr * Math.min(70, found.value) / 100) : Math.round(found.value);
  const capped = Math.min(
    packagePriceInr,
    found.maxDiscountInr > 0 ? Math.min(rawDiscount, found.maxDiscountInr) : rawDiscount
  );
  return { coupon: found, discountInr: Math.max(0, capped) };
}
function computeFinanceSummary(orders) {
  const verified = orders.filter((o) => o.paymentStatus === "verified");
  return verified.reduce(
    (acc, o) => {
      acc.totalVerifiedOrders += 1;
      acc.totalGrossRevenueInr += o.sellingPriceInr || 0;
      acc.totalDeliveryCollectedInr += o.deliveryFeeInr || 0;
      acc.totalDiscountsInr += o.discountInr || 0;
      acc.totalVendorCostInr += o.vendorCostTotalInr || 0;
      acc.totalPackagingCostInr += o.packagingCostInr || 0;
      acc.totalDeliveryExpenseInr += o.deliveryExpenseInr || 0;
      acc.totalPlatformCommissionInr += o.platformCommissionInr || 0;
      acc.totalNetProfitInr += o.netProfitInr || 0;
      return acc;
    },
    {
      totalVerifiedOrders: 0,
      totalGrossRevenueInr: 0,
      totalDeliveryCollectedInr: 0,
      totalDiscountsInr: 0,
      totalVendorCostInr: 0,
      totalPackagingCostInr: 0,
      totalDeliveryExpenseInr: 0,
      totalPlatformCommissionInr: 0,
      totalNetProfitInr: 0
    }
  );
}
function registerMysteryBoxRoutes(baseRouter, deps) {
  const router = {
    get: (p, ...h) => baseRouter.get(`/mystery-boxes${p}`, ...h),
    post: (p, ...h) => baseRouter.post(`/mystery-boxes${p}`, ...h),
    put: (p, ...h) => baseRouter.put(`/mystery-boxes${p}`, ...h),
    patch: (p, ...h) => baseRouter.patch(`/mystery-boxes${p}`, ...h),
    delete: (p, ...h) => baseRouter.delete(`/mystery-boxes${p}`, ...h)
  };
  async function loadPackages(supabase) {
    return loadPackagesFromTable(supabase, deps.mediaBucket);
  }
  async function savePackages(supabase, packages) {
    return savePackagesToTable(supabase, packages);
  }
  async function loadOrders(supabase) {
    const { data, error } = await supabase.from("mystery_box_orders").select("payload").order("created_at", { ascending: false }).limit(2e3);
    if (error) {
      throw new Error(`Failed to load Mystery Box orders: ${error.message}`);
    }
    return (data || []).map((row) => row.payload).filter((o) => Boolean(o && typeof o === "object"));
  }
  async function saveOrders(supabase, orders) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (orders.length > 0) {
      const rows = orders.map((o) => ({
        id: o.id,
        user_id: o.userId || "guest",
        package_id: o.packageId || "",
        payment_status: o.paymentStatus || "pending",
        delivery_status: o.deliveryStatus || "payment_pending",
        payload: o,
        created_at: o.createdAt || nowIso,
        updated_at: o.updatedAt || nowIso
      }));
      const { error } = await supabase.from("mystery_box_orders").upsert(rows, { onConflict: "id" });
      if (error) {
        throw new Error(`Failed to save Mystery Box orders: ${error.message}`);
      }
    }
  }
  async function loadSubmissions(supabase) {
    const { data, error } = await supabase.from("mystery_box_submissions").select("payload").order("created_at", { ascending: false }).limit(1e3);
    if (error) {
      throw new Error(`Failed to load Mystery Box submissions: ${error.message}`);
    }
    return (data || []).map((row) => row.payload).filter((s) => Boolean(s && typeof s === "object"));
  }
  async function saveSubmissions(supabase, submissions) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (submissions.length > 0) {
      const rows = submissions.map((s) => ({
        id: s.id,
        vendor_id: s.vendorId || "",
        status: s.status || "pending",
        payload: s,
        created_at: s.createdAt || nowIso,
        updated_at: s.updatedAt || nowIso
      }));
      const { error } = await supabase.from("mystery_box_submissions").upsert(rows, { onConflict: "id" });
      if (error) {
        throw new Error(`Failed to save Mystery Box submissions: ${error.message}`);
      }
    }
  }
  async function loadMarketing(supabase) {
    const { data, error } = await supabase.from("mystery_box_marketing").select("payload").eq("id", "default").maybeSingle();
    if (error) {
      if (isTablePermissionDenied(error)) {
        if (!warnedMarketingPermission) {
          warnedMarketingPermission = true;
          console.warn(
            `[MysteryBox] Permission denied reading public.mystery_box_marketing (${error.message}). Falling back to default marketing settings. ${PRIVATE_TABLE_GRANT_HINT}`
          );
        }
        return DEFAULT_MARKETING_CONFIG;
      }
      throw new Error(`Failed to load Mystery Box marketing settings: ${error.message}`);
    }
    const fromTable = data?.payload;
    if (fromTable && typeof fromTable === "object" && Object.keys(fromTable).length > 0) {
      marketingMigrationChecked = true;
      return {
        ...DEFAULT_MARKETING_CONFIG,
        ...fromTable,
        coupons: Array.isArray(fromTable.coupons) && fromTable.coupons.length > 0 ? fromTable.coupons : DEFAULT_MARKETING_CONFIG.coupons
      };
    }
    if (!marketingMigrationChecked) {
      marketingMigrationChecked = true;
      const legacy = await readJsonFromBucket(
        supabase,
        deps.mediaBucket,
        MARKETING_OBJECT,
        {}
      );
      if (legacy && typeof legacy === "object" && Object.keys(legacy).length > 0) {
        const merged = {
          ...DEFAULT_MARKETING_CONFIG,
          ...legacy,
          coupons: Array.isArray(legacy.coupons) && legacy.coupons.length > 0 ? legacy.coupons : DEFAULT_MARKETING_CONFIG.coupons
        };
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const { error: importErr } = await supabase.from("mystery_box_marketing").upsert(
          { id: "default", payload: merged, updated_at: merged.updatedAt || nowIso },
          { onConflict: "id", ignoreDuplicates: true }
        );
        if (importErr) {
          console.warn("[MysteryBox marketing legacy import warning]:", importErr.message);
        }
        return merged;
      }
    }
    return DEFAULT_MARKETING_CONFIG;
  }
  async function saveMarketing(supabase, marketing) {
    marketingMigrationChecked = true;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const payload = {
      ...marketing,
      updatedAt: nowIso
    };
    const { error } = await supabase.from("mystery_box_marketing").upsert({ id: "default", payload, updated_at: nowIso }, { onConflict: "id" });
    if (error) {
      if (isTablePermissionDenied(error)) {
        throw new Error(
          `Permission denied saving public.mystery_box_marketing. ${PRIVATE_TABLE_GRANT_HINT}`
        );
      }
      throw new Error(`Failed to save Mystery Box marketing settings: ${error.message}`);
    }
  }
  async function loadPaymentControls(supabase) {
    try {
      const { data } = await supabase.from("site_settings").select("promo_enabled, site_title, site_description, promo_text").eq("id", "payment_controls").maybeSingle();
      return {
        // Razorpay is used for vendor Business Plan subscriptions only, not product orders
        razorpayLive: false,
        manualUpiId: typeof data?.site_title === "string" && data.site_title.trim() ? data.site_title.trim() : "",
        manualUpiMerchantName: typeof data?.site_description === "string" && data.site_description.trim() ? data.site_description.trim() : "",
        manualUpiQrUrl: typeof data?.promo_text === "string" && data.promo_text.trim() ? data.promo_text.trim() : ""
      };
    } catch {
      return {
        razorpayLive: false,
        manualUpiId: "",
        manualUpiMerchantName: "",
        manualUpiQrUrl: ""
      };
    }
  }
  router.get("/catalog", async (_req, res) => {
    try {
      const supabase = deps.getSupabase();
      const [packages, marketing, paymentControls] = await Promise.all([
        loadPackages(supabase),
        loadMarketing(supabase),
        loadPaymentControls(supabase)
      ]);
      const publicPackages = packages.filter((p) => p.active !== false).map(stripPublicPackageSecrets);
      res.json({
        packages: publicPackages,
        marketing: sanitizePublicMarketing(marketing),
        razorpayLive: paymentControls.razorpayLive,
        razorpayKeyId: paymentControls.razorpayLive ? process.env.RAZORPAY_KEY_ID || null : null
      });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to load Mystery Boxes catalog.");
    }
  });
  router.post("/coupons/validate", async (req, res) => {
    try {
      const supabase = deps.getSupabase();
      const { code, packageId } = req.body || {};
      const [packages, marketing] = await Promise.all([
        loadPackages(supabase),
        loadMarketing(supabase)
      ]);
      const pkg = packages.find((p) => p.id === packageId && p.active !== false);
      if (!pkg) {
        return res.status(404).json({ error: "Selected Mystery Box package was not found." });
      }
      const result = evaluateCoupon(marketing.coupons, code, pkg.priceInr);
      if (result.error) {
        return res.status(400).json({ error: result.error });
      }
      res.json({
        valid: Boolean(result.coupon),
        code: result.coupon?.code || "",
        description: result.coupon?.description || "",
        discountInr: result.discountInr
      });
    } catch (err) {
      deps.handleApiError(res, err, "Could not validate promo code.");
    }
  });
  router.post("/orders/initiate", deps.requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const body = req.body || {};
      const packageId = clampStr(body.packageId, 2, 80);
      const idempotencyKey = clampStr(
        body.idempotencyKey,
        6,
        120,
        `idem-${user.uid}-${Date.now()}`
      );
      const customerName = clampStr(body.customerName, 2, 100);
      const customerPhone = clampStr(body.customerPhone, 7, 24);
      const isGift = Boolean(body.isGift);
      const recipientName = clampStr(
        isGift ? body.recipientName : customerName,
        2,
        100,
        customerName
      );
      const recipientPhone = clampStr(
        isGift ? body.recipientPhone : customerPhone,
        7,
        24,
        customerPhone
      );
      const deliveryAddress = clampStr(body.deliveryAddress, 6, 360);
      const deliveryCity = clampStr(body.deliveryCity, 2, 80, "Hyderabad");
      const deliveryDate = clampStr(body.deliveryDate, 8, 20);
      const deliverySlot = clampStr(body.deliverySlot, 3, 60);
      const giftMessage = clampStr(body.giftMessage, 0, 320, "");
      const dietaryPreference = body.dietaryPreference === "eggless_only" ? "eggless_only" : "any";
      const paymentMethod = body.paymentMethod === "card" || body.paymentMethod === "netbanking" || body.paymentMethod === "razorpay" ? body.paymentMethod : "upi";
      if (!packageId || !customerName || !customerPhone || !deliveryAddress) {
        return res.status(400).json({ error: "Please complete your name, phone, and Hyderabad delivery address." });
      }
      if (deliveryCity.trim().toLowerCase() !== "hyderabad") {
        return res.status(400).json({
          error: "Mystery Box delivery is currently available exclusively in Hyderabad."
        });
      }
      if (!deliveryDate || !deliverySlot) {
        return res.status(400).json({ error: "Please select a scheduled delivery date and time slot." });
      }
      const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1e3);
      const todayIstIso = nowIst.toISOString().slice(0, 10);
      if (deliveryDate <= todayIstIso) {
        return res.status(400).json({
          error: "Same-day delivery is not available. Please choose tomorrow or a later date."
        });
      }
      const supabase = deps.getSupabase();
      const paymentControls = await loadPaymentControls(supabase);
      const result = await withMysteryBoxLock(async () => {
        const [packages, orders, marketing] = await Promise.all([
          loadPackages(supabase),
          loadOrders(supabase),
          loadMarketing(supabase)
        ]);
        const existing = orders.find(
          (o) => o.idempotencyKey === idempotencyKey && o.userId === user.uid
        );
        if (existing) {
          const paymentSessionToken2 = createPaymentSessionToken(
            existing.id,
            user.uid,
            existing.totalPaidInr
          );
          return { order: existing, paymentSessionToken: paymentSessionToken2, marketing };
        }
        const pkg = packages.find((p) => p.id === packageId && p.active !== false);
        if (!pkg) {
          throw new Error("Selected Mystery Box is no longer available.");
        }
        if (!pkg.deliveryAvailable || pkg.stockCount <= 0) {
          throw new Error("This Mystery Box is currently out of stock.");
        }
        const couponEval = evaluateCoupon(marketing.coupons, body.couponCode, pkg.priceInr);
        if (body.couponCode && couponEval.error) {
          throw new Error(couponEval.error);
        }
        const deliveryFeeInr = pkg.priceInr >= marketing.freeDeliveryAboveInr ? 0 : Math.max(0, pkg.deliveryFeeInr ?? marketing.defaultDeliveryFeeInr);
        const totalPaidInr = Math.max(
          1,
          pkg.priceInr + deliveryFeeInr - couponEval.discountInr
        );
        const reserved = reserveCuratedItemsForOrder(pkg, dietaryPreference);
        const packagingCostInr = Math.max(0, pkg.packagingCostInr || 0);
        const deliveryExpenseInr = Math.max(0, pkg.estimatedDeliveryCostInr || 0);
        const platformCommissionInr = Math.round(
          (pkg.priceInr - couponEval.discountInr) * Math.max(0, Math.min(50, marketing.platformCommissionPercent || 18)) / 100
        );
        const netProfitInr = totalPaidInr - reserved.totalVendorCostInr - packagingCostInr - deliveryExpenseInr;
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const orderId = `mbo-${Date.now().toString(36)}-${crypto2.randomBytes(3).toString("hex")}`;
        const orderRef = `FMB-MB-${Math.floor(1e5 + crypto2.randomInt(899999))}`;
        const newOrder = {
          id: orderId,
          orderRef,
          idempotencyKey,
          userId: user.uid,
          customerName,
          customerEmail: user.email || "",
          customerPhone,
          packageId: pkg.id,
          packageName: pkg.name,
          packageImage: pkg.image,
          theme: pkg.theme,
          sellingPriceInr: pkg.priceInr,
          deliveryFeeInr,
          discountInr: couponEval.discountInr,
          ...couponEval.coupon ? { couponCode: couponEval.coupon.code } : {},
          totalPaidInr,
          paymentStatus: "pending",
          paymentMethod: paymentControls.razorpayLive && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? "razorpay" : "upi",
          isGift,
          recipientName,
          recipientPhone,
          deliveryAddress,
          deliveryCity,
          deliveryDate,
          deliverySlot,
          ...giftMessage ? { giftMessage } : {},
          dietaryPreference,
          fulfillmentModel: pkg.fulfillmentModel,
          guaranteedMinValueInr: pkg.guaranteedMinValueInr,
          assignedItems: reserved.assignedItems,
          assignedTotalRetailValueInr: reserved.totalRetailValueInr,
          contentsAuditLog: [],
          deliveryStatus: "payment_pending",
          vendorFulfillments: reserved.vendorFulfillments,
          vendorCostTotalInr: reserved.totalVendorCostInr,
          packagingCostInr,
          deliveryExpenseInr,
          platformCommissionInr,
          netProfitInr,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        orders.unshift(newOrder);
        await saveOrders(supabase, orders.slice(0, 1500));
        const paymentSessionToken = createPaymentSessionToken(
          newOrder.id,
          user.uid,
          newOrder.totalPaidInr
        );
        return { order: newOrder, paymentSessionToken, marketing };
      });
      let razorpayOrder = null;
      const rzpKey = (process.env.RAZORPAY_KEY_ID || "").trim();
      const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
      const amountPaise = Math.round(result.order.totalPaidInr * 100);
      if (paymentControls.razorpayLive && rzpKey && rzpSecret && amountPaise >= 100) {
        try {
          const authHeader = Buffer.from(`${rzpKey}:${rzpSecret}`).toString("base64");
          const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: {
              Authorization: `Basic ${authHeader}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              amount: amountPaise,
              currency: "INR",
              receipt: result.order.orderRef,
              notes: { orderId: result.order.id, packageId: result.order.packageId }
            })
          });
          if (rzpRes.ok) {
            razorpayOrder = await rzpRes.json();
          }
        } catch {
          razorpayOrder = null;
        }
      }
      const activeUpiHandle = paymentControls.manualUpiId || result.marketing.upiHandle;
      const activeUpiMerchantName = paymentControls.manualUpiMerchantName || result.marketing.upiMerchantName;
      const upiUri = `upi://pay?pa=${encodeURIComponent(activeUpiHandle)}&pn=${encodeURIComponent(activeUpiMerchantName)}&am=${result.order.totalPaidInr}&cu=INR&tn=${encodeURIComponent(`Mystery Box ${result.order.orderRef}`)}`;
      res.status(201).json({
        order: stripOrderForCustomer(result.order),
        paymentSessionToken: result.paymentSessionToken,
        upiUri,
        upiHandle: activeUpiHandle,
        upiMerchantName: activeUpiMerchantName,
        manualUpiQrUrl: paymentControls.manualUpiQrUrl || "",
        razorpayLive: paymentControls.razorpayLive,
        razorpayKeyId: paymentControls.razorpayLive && razorpayOrder ? rzpKey : null,
        razorpayMode: rzpKey.startsWith("rzp_live_") ? "live" : "test",
        razorpayOrder: paymentControls.razorpayLive ? razorpayOrder : null
      });
    } catch (err) {
      deps.handleApiError(res, err, "Unable to initiate Mystery Box order.");
    }
  });
  router.post(
    "/orders/:orderId/verify-payment",
    deps.requireAuth,
    async (req, res) => {
      try {
        const user = req.user;
        const orderId = sanitizeId(req.params.orderId, "mbo");
        const body = req.body || {};
        const paymentSessionToken = clampStr(body.paymentSessionToken, 0, 600);
        const paymentProviderRef = clampStr(body.paymentProviderRef, 0, 120);
        const paymentMethod = body.paymentMethod === "card" || body.paymentMethod === "netbanking" || body.paymentMethod === "razorpay" ? body.paymentMethod : "upi";
        const razorpayOrderId = clampStr(body.razorpay_order_id, 0, 120);
        const razorpayPaymentId = clampStr(body.razorpay_payment_id, 0, 120);
        const razorpaySignature = clampStr(body.razorpay_signature, 0, 200);
        const supabase = deps.getSupabase();
        const paymentControls = await loadPaymentControls(supabase);
        if (!paymentControls.razorpayLive && !deps.isRootAdmin(user)) {
          return res.status(403).json({
            error: "We'll confirm your manual UPI payment on WhatsApp within a few hours and unlock your digital unboxing once verified."
          });
        }
        const verifiedOrder = await withMysteryBoxLock(async () => {
          const [orders, packages] = await Promise.all([
            loadOrders(supabase),
            loadPackages(supabase)
          ]);
          const idx = orders.findIndex((o) => o.id === orderId);
          if (idx === -1) {
            throw new Error("Order not found.");
          }
          const order = orders[idx];
          if (order.userId !== user.uid && !deps.isRootAdmin(user)) {
            const forbidden = new Error("You are not authorized to verify this order.");
            forbidden.statusCode = 403;
            throw forbidden;
          }
          if (order.paymentStatus === "verified") {
            return order;
          }
          if (order.paymentStatus === "refunded" || order.deliveryStatus === "cancelled") {
            throw new Error("This order has already been cancelled or refunded.");
          }
          let verifiedMethod = paymentMethod;
          let verifiedRef = paymentProviderRef;
          const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
          const hasAnyRzpField = Boolean(razorpayOrderId || razorpayPaymentId || razorpaySignature);
          if (paymentMethod === "razorpay" || hasAnyRzpField) {
            if (!rzpSecret) {
              throw Object.assign(
                new Error("Razorpay is not configured on the server yet."),
                { statusCode: 503 }
              );
            }
            if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
              throw Object.assign(
                new Error("Missing Razorpay order ID, payment ID, or signature."),
                { statusCode: 400 }
              );
            }
            const cleanSig = razorpaySignature.trim().toLowerCase();
            if (!/^[0-9a-f]{64}$/.test(cleanSig)) {
              throw Object.assign(
                new Error("Payment gateway signature verification failed."),
                { statusCode: 400 }
              );
            }
            const expectedRzpSig = crypto2.createHmac("sha256", rzpSecret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest("hex");
            const a = Buffer.from(cleanSig, "hex");
            const b = Buffer.from(expectedRzpSig, "hex");
            if (a.length !== b.length || !crypto2.timingSafeEqual(a, b)) {
              throw Object.assign(
                new Error("Payment gateway signature verification failed."),
                { statusCode: 400 }
              );
            }
            verifiedMethod = "razorpay";
            verifiedRef = razorpayPaymentId;
          } else {
            const sessionValid = verifyPaymentSessionToken(
              paymentSessionToken,
              order.id,
              order.userId,
              order.totalPaidInr
            );
            if (!sessionValid) {
              throw new Error("Invalid or expired payment verification session. Please retry checkout.");
            }
            if (!paymentProviderRef || paymentProviderRef.length < 6) {
              throw new Error("Please enter a valid payment transaction / UTR reference (min 6 chars).");
            }
            const duplicateRef = orders.find(
              (o) => o.id !== order.id && o.paymentStatus === "verified" && o.paymentProviderRef && o.paymentProviderRef.toLowerCase() === paymentProviderRef.toLowerCase()
            );
            if (duplicateRef) {
              throw new Error("This payment reference has already been used for another order.");
            }
          }
          const pkgIdx = packages.findIndex((p) => p.id === order.packageId);
          if (pkgIdx !== -1) {
            if (packages[pkgIdx].stockCount <= 0) {
              throw new Error("This Mystery Box just sold out before payment settled.");
            }
            packages[pkgIdx] = {
              ...packages[pkgIdx],
              stockCount: Math.max(0, packages[pkgIdx].stockCount - 1),
              updatedAt: (/* @__PURE__ */ new Date()).toISOString()
            };
            await savePackages(supabase, packages);
          }
          const nowIso = (/* @__PURE__ */ new Date()).toISOString();
          const updated = {
            ...order,
            paymentStatus: "verified",
            paymentMethod: verifiedMethod,
            paymentProviderRef: verifiedRef,
            verifiedAt: nowIso,
            deliveryStatus: "confirmed",
            updatedAt: nowIso
          };
          orders[idx] = updated;
          await saveOrders(supabase, orders);
          return updated;
        });
        res.json({ order: stripOrderForCustomer(verifiedOrder) });
      } catch (err) {
        const statusCode = err?.statusCode;
        if (statusCode === 400 || statusCode === 403 || statusCode === 503) {
          return res.status(statusCode).json({ error: err.message });
        }
        deps.handleApiError(res, err, "Payment verification failed.");
      }
    }
  );
  router.post(
    "/orders/:orderId/mark-failed",
    deps.requireAuth,
    async (req, res) => {
      try {
        const user = req.user;
        const orderId = sanitizeId(req.params.orderId, "mbo");
        const supabase = deps.getSupabase();
        await withMysteryBoxLock(async () => {
          const orders = await loadOrders(supabase);
          const idx = orders.findIndex((o) => o.id === orderId);
          if (idx === -1) return;
          const order = orders[idx];
          if (order.userId !== user.uid && !deps.isRootAdmin(user)) return;
          if (order.paymentStatus === "verified") return;
          orders[idx] = {
            ...order,
            paymentStatus: "failed",
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          await saveOrders(supabase, orders);
        });
        res.json({ ok: true });
      } catch (err) {
        deps.handleApiError(res, err, "Could not update payment status.");
      }
    }
  );
  router.get("/orders/mine", deps.requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const supabase = deps.getSupabase();
      const orders = await loadOrders(supabase);
      const mine = orders.filter((o) => o.userId === user.uid).map(stripOrderForCustomer);
      res.json({ orders: mine });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to load your Mystery Box orders.");
    }
  });
  router.get("/orders/:orderId", deps.requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const orderId = sanitizeId(req.params.orderId, "mbo");
      const supabase = deps.getSupabase();
      const orders = await loadOrders(supabase);
      const order = orders.find((o) => o.id === orderId || o.orderRef === req.params.orderId);
      if (!order) {
        return res.status(404).json({ error: "Mystery Box order not found." });
      }
      if (order.userId !== user.uid && !deps.isRootAdmin(user)) {
        return res.status(403).json({ error: "You cannot view or open another customer\u2019s Mystery Box." });
      }
      res.json({
        order: deps.isRootAdmin(user) ? order : stripOrderForCustomer(order)
      });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to load Mystery Box order.");
    }
  });
  router.post(
    "/orders/:orderId/unbox",
    deps.requireAuth,
    async (req, res) => {
      try {
        const user = req.user;
        const orderId = sanitizeId(req.params.orderId, "mbo");
        const supabase = deps.getSupabase();
        const order = await withMysteryBoxLock(async () => {
          const orders = await loadOrders(supabase);
          const idx = orders.findIndex((o) => o.id === orderId);
          if (idx === -1) {
            throw new Error("Mystery Box order not found.");
          }
          const found = orders[idx];
          if (found.userId !== user.uid && !deps.isRootAdmin(user)) {
            const forbidden = new Error("Only the order owner can unwrap this Mystery Box.");
            forbidden.statusCode = 403;
            throw forbidden;
          }
          if (found.paymentStatus !== "verified") {
            throw new Error("Payment must be verified before unwrapping your Mystery Box.");
          }
          if (found.unboxedAt) {
            return found;
          }
          const nowIso = (/* @__PURE__ */ new Date()).toISOString();
          const updated = {
            ...found,
            unboxedAt: nowIso,
            updatedAt: nowIso
          };
          orders[idx] = updated;
          await saveOrders(supabase, orders);
          return updated;
        });
        res.json({ order: stripOrderForCustomer(order) });
      } catch (err) {
        const statusCode = err?.statusCode;
        if (statusCode === 403) {
          return res.status(403).json({ error: err.message });
        }
        deps.handleApiError(res, err, "Unable to unwrap Mystery Box.");
      }
    }
  );
  router.get("/vendor/mine", deps.requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const supabase = deps.getSupabase();
      const { data: ownedVendors } = await supabase.from("vendors").select("id, name, city").eq("owner_id", user.uid);
      const ownedIds = new Set((ownedVendors || []).map((v) => String(v.id)));
      const [submissions, orders] = await Promise.all([
        loadSubmissions(supabase),
        loadOrders(supabase)
      ]);
      const mySubmissions = submissions.filter(
        (s) => s.ownerId === user.uid || ownedIds.has(s.vendorId)
      );
      const assignedFulfillments = [];
      for (const order of orders) {
        if (order.paymentStatus !== "verified") continue;
        for (const f of order.vendorFulfillments || []) {
          if (ownedIds.has(f.vendorId) || deps.isRootAdmin(user)) {
            assignedFulfillments.push({
              orderId: order.id,
              orderRef: order.orderRef,
              packageName: order.packageName,
              deliveryDate: order.deliveryDate,
              deliverySlot: order.deliverySlot,
              deliveryCity: order.deliveryCity,
              deliveryStatus: order.deliveryStatus,
              fulfillment: f
            });
          }
        }
      }
      const totalEarnedInr = assignedFulfillments.reduce(
        (sum, item) => sum + (item.fulfillment.totalVendorCostInr || 0),
        0
      );
      res.json({
        submissions: mySubmissions,
        assignedFulfillments,
        totalEarnedInr
      });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to load vendor Mystery Box data.");
    }
  });
  router.post("/vendor/submissions", deps.requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const body = req.body || {};
      const vendorId = clampStr(body.vendorId, 2, 80);
      const productName = clampStr(body.productName, 2, 120);
      if (!vendorId || !productName) {
        return res.status(400).json({ error: "Vendor and product name are required." });
      }
      const supabase = deps.getSupabase();
      const { data: vendorRow } = await supabase.from("vendors").select("id, name, owner_id, city").eq("id", vendorId).maybeSingle();
      if (!deps.isRootAdmin(user) && (!vendorRow || String(vendorRow.owner_id || "") !== user.uid)) {
        return res.status(403).json({ error: "You can only submit Mystery Box products for your own storefront." });
      }
      const uploadedImage = body.image ? await deps.uploadDataUrlIfNeeded(
        supabase,
        body.image,
        `mystery-boxes/vendor-${sanitizeId(vendorId)}`
      ) : null;
      const contributionPriceInr = Math.max(
        20,
        Math.min(25e3, Math.round(Number(body.contributionPriceInr) || 120))
      );
      const retailValueInr = Math.max(
        contributionPriceInr,
        Math.min(5e4, Math.round(Number(body.retailValueInr) || Math.round(contributionPriceInr * 1.6)))
      );
      const dietary = body.dietary === "veg" || body.dietary === "non-veg" || body.dietary === "mixed" ? body.dietary : "eggless";
      const allergens = Array.isArray(body.allergens) ? body.allergens.map((a) => typeof a === "string" ? a.trim().slice(0, 40) : "").filter(Boolean).slice(0, 10) : [];
      const deliveryAreas = Array.isArray(body.deliveryAreas) ? body.deliveryAreas.map((a) => typeof a === "string" ? a.trim().slice(0, 60) : "").filter(Boolean).slice(0, 12) : [String(vendorRow?.city || "Local City")];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const submission = {
        id: `mbs-${Date.now().toString(36)}-${crypto2.randomBytes(3).toString("hex")}`,
        vendorId,
        vendorName: clampStr(body.vendorName, 2, 100, String(vendorRow?.name || "Partner Baker")),
        ownerId: user.uid,
        ownerEmail: user.email || "",
        city: clampStr(body.city, 2, 80, String(vendorRow?.city || "Bengaluru")),
        deliveryAreas,
        productName,
        category: clampStr(body.category, 2, 60, "Brownies"),
        shortDescription: clampStr(body.shortDescription, 2, 240, "Freshly baked artisanal treat."),
        quantityAvailable: Math.max(1, Math.min(500, Math.round(Number(body.quantityAvailable) || 10))),
        unitLabel: clampStr(body.unitLabel, 1, 30, "pcs"),
        contributionPriceInr,
        retailValueInr,
        image: uploadedImage || "preset:hero",
        prepTimeHours: Math.max(1, Math.min(72, Math.round(Number(body.prepTimeHours) || 4))),
        bestBefore: clampStr(body.bestBefore, 2, 80, "48 hours chilled"),
        dietary,
        allergens,
        status: "pending",
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await withMysteryBoxLock(async () => {
        const list = await loadSubmissions(supabase);
        list.unshift(submission);
        await saveSubmissions(supabase, list.slice(0, 1e3));
      });
      res.status(201).json({ submission });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to submit Mystery Box product.");
    }
  });
  router.patch(
    "/vendor/fulfillment/:orderId",
    deps.requireAuth,
    async (req, res) => {
      try {
        const user = req.user;
        const orderId = sanitizeId(req.params.orderId, "mbo");
        const body = req.body || {};
        const vendorId = clampStr(body.vendorId, 2, 80);
        const rawStatus = body.status;
        if (rawStatus !== "accepted" && rawStatus !== "preparing" && rawStatus !== "ready_for_pickup" && rawStatus !== "completed") {
          return res.status(400).json({ error: "Invalid fulfillment status." });
        }
        const status = rawStatus;
        const supabase = deps.getSupabase();
        const { data: ownedVendors } = await supabase.from("vendors").select("id").eq("owner_id", user.uid);
        const ownedIds = new Set((ownedVendors || []).map((v) => String(v.id)));
        if (!deps.isRootAdmin(user) && !ownedIds.has(vendorId)) {
          return res.status(403).json({ error: "Not authorized to update this vendor task." });
        }
        await withMysteryBoxLock(async () => {
          const orders = await loadOrders(supabase);
          const idx = orders.findIndex((o) => o.id === orderId);
          if (idx === -1) throw new Error("Order not found.");
          const order = orders[idx];
          const nowIso = (/* @__PURE__ */ new Date()).toISOString();
          const nextFulfillments = (order.vendorFulfillments || []).map(
            (f) => f.vendorId === vendorId ? { ...f, status, updatedAt: nowIso } : f
          );
          let nextDeliveryStatus = order.deliveryStatus;
          if (status === "preparing" && order.deliveryStatus === "confirmed") {
            nextDeliveryStatus = "vendor_preparing";
          } else if (status === "ready_for_pickup" && (order.deliveryStatus === "confirmed" || order.deliveryStatus === "vendor_preparing")) {
            nextDeliveryStatus = "packing";
          }
          orders[idx] = {
            ...order,
            vendorFulfillments: nextFulfillments,
            deliveryStatus: nextDeliveryStatus,
            updatedAt: nowIso
          };
          await saveOrders(supabase, orders);
        });
        res.json({ ok: true });
      } catch (err) {
        deps.handleApiError(res, err, "Could not update fulfillment status.");
      }
    }
  );
  router.get("/admin/state", deps.requireAdmin, async (_req, res) => {
    try {
      const supabase = deps.getSupabase();
      const [packages, orders, submissions, marketing] = await Promise.all([
        loadPackages(supabase),
        loadOrders(supabase),
        loadSubmissions(supabase),
        loadMarketing(supabase)
      ]);
      res.json({
        packages,
        orders,
        submissions,
        marketing,
        finance: computeFinanceSummary(orders)
      });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to load Mystery Boxes admin state.");
    }
  });
  router.put("/admin/packages/:packageId", deps.requireAdmin, async (req, res) => {
    try {
      const supabase = deps.getSupabase();
      const packageId = sanitizeId(req.params.packageId, "mbox");
      const p = req.body || {};
      const uploadedImage = p.image ? await deps.uploadDataUrlIfNeeded(supabase, p.image, `mystery-boxes/pkg-${packageId}`) : null;
      const imageValue = uploadedImage || sanitizeSafeImageRef(p.image, "preset:celebration");
      const theme = typeof p.theme === "string" && VALID_THEMES.has(p.theme) ? p.theme : "everyday";
      const fulfillmentModel = typeof p.fulfillmentModel === "string" && VALID_FULFILLMENT.has(p.fulfillmentModel) ? p.fulfillmentModel : "central_packing";
      const dietarySummary = p.dietarySummary === "veg" || p.dietarySummary === "non-veg" || p.dietarySummary === "mixed" ? p.dietarySummary : "eggless";
      const priceInr = Math.max(99, Math.min(1e5, Math.round(Number(p.priceInr) || 499)));
      const guaranteedMinValueInr = Math.max(
        priceInr,
        Math.min(2e5, Math.round(Number(p.guaranteedMinValueInr) || Math.round(priceInr * 1.25)))
      );
      const rawPool = Array.isArray(p.curatedItems) ? p.curatedItems.slice(0, 24) : [];
      const curatedItems = [];
      for (let i = 0; i < rawPool.length; i++) {
        const item = rawPool[i] || {};
        const itemId = sanitizeId(item.id || `${packageId}-item-${i + 1}`, "mbi");
        const uploadedItemImg = item.image ? await deps.uploadDataUrlIfNeeded(
          supabase,
          item.image,
          `mystery-boxes/item-${itemId}`
        ) : null;
        curatedItems.push({
          id: itemId,
          productName: clampStr(item.productName, 2, 120, `Goodie ${i + 1}`),
          category: clampStr(item.category, 2, 60, "Bakery Goodies"),
          shortDescription: clampStr(item.shortDescription, 0, 220, "Freshly curated treat."),
          quantity: Math.max(1, Math.min(50, Math.round(Number(item.quantity) || 1))),
          unitLabel: clampStr(item.unitLabel, 1, 30, "pcs"),
          vendorId: clampStr(item.vendorId, 1, 80, "fmb-central"),
          vendorName: clampStr(item.vendorName, 2, 100, "FindMyBites Partner Baker"),
          vendorContributionCostInr: Math.max(
            0,
            Math.min(5e4, Math.round(Number(item.vendorContributionCostInr) || 100))
          ),
          retailValueInr: Math.max(
            0,
            Math.min(1e5, Math.round(Number(item.retailValueInr) || 180))
          ),
          image: uploadedItemImg || sanitizeSafeImageRef(item.image, imageValue),
          dietary: item.dietary === "veg" || item.dietary === "non-veg" || item.dietary === "mixed" ? item.dietary : "eggless",
          allergens: Array.isArray(item.allergens) ? item.allergens.map((a) => typeof a === "string" ? a.trim().slice(0, 40) : "").filter(Boolean).slice(0, 8) : [],
          bestBefore: clampStr(item.bestBefore, 2, 80, "48 hours chilled"),
          prepHours: Math.max(1, Math.min(72, Math.round(Number(item.prepHours) || 3))),
          isBackupAlternative: Boolean(item.isBackupAlternative),
          showVendorName: item.showVendorName !== false
        });
      }
      const name = clampStr(p.name, 2, 100, "Mystery Box");
      const savedPkg = {
        id: packageId,
        slug: sanitizeSlug(p.slug || name),
        name,
        tagline: clampStr(p.tagline, 2, 140, "Unwrap a sealed mystery surprise!"),
        theme,
        priceInr,
        guaranteedMinValueInr,
        minGoodiesCount: Math.max(1, Math.min(30, Math.round(Number(p.minGoodiesCount) || 4))),
        description: clampStr(
          p.description,
          5,
          900,
          "A sealed FindMyBites mystery box delivered across Hyderabad."
        ),
        categoryExpectations: ["Mystery"],
        image: imageValue,
        gallery: [imageValue],
        stockCount: Math.max(0, Math.min(5e3, Math.round(Number(p.stockCount) || 0))),
        stockCountConfigured: true,
        deliveryAvailable: p.deliveryAvailable !== false,
        deliveryCities: ["Hyderabad"],
        estimatedDeliveryTime: clampStr(
          p.estimatedDeliveryTime,
          2,
          80,
          "Next-Day / Scheduled Delivery (Hyderabad \xB7 Min 24 hrs)"
        ),
        deliveryFeeInr: Math.max(0, Math.min(2e3, Math.round(Number(p.deliveryFeeInr) || 0))),
        packagingCostInr: Math.max(0, Math.min(5e3, Math.round(Number(p.packagingCostInr) || 60))),
        estimatedDeliveryCostInr: Math.max(
          0,
          Math.min(5e3, Math.round(Number(p.estimatedDeliveryCostInr) || 75))
        ),
        fulfillmentModel,
        dietarySummary,
        allergenNotice: clampStr(
          p.allergenNotice,
          0,
          240,
          "Contains dairy, wheat/gluten, and cocoa. May contain traces of nuts."
        ),
        storageNote: clampStr(
          p.storageNote,
          0,
          240,
          "Keep refrigerated at 4\u20138\xB0C on arrival."
        ),
        cancellationPolicy: clampStr(
          p.cancellationPolicy,
          0,
          300,
          "Free cancellation up to 4 hours before baking slot."
        ),
        active: p.active !== false,
        featured: Boolean(p.featured),
        sortOrder: Math.max(1, Math.min(999, Math.round(Number(p.sortOrder) || 10))),
        curatedItems,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await withMysteryBoxLock(async () => {
        const current = await loadPackages(supabase);
        const next = current.filter((item) => item.id !== packageId);
        next.push(savedPkg);
        next.sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99));
        await savePackages(supabase, next);
      });
      await deps.recordAdminAuditLog?.(supabase, req.user, {
        action: "mystery_box_package_saved",
        targetType: "mystery_box_package",
        targetId: packageId,
        targetLabel: savedPkg.name,
        details: `price=\u20B9${savedPkg.priceInr} \xB7 stock=${savedPkg.stockCount} \xB7 active=${savedPkg.active}`
      });
      res.json({ package: savedPkg });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to save Mystery Box package.");
    }
  });
  router.delete(
    "/admin/packages/:packageId",
    deps.requireAdmin,
    async (req, res) => {
      try {
        const supabase = deps.getSupabase();
        const packageId = sanitizeId(req.params.packageId, "mbox");
        await withMysteryBoxLock(async () => {
          const current = await loadPackages(supabase);
          const next = current.filter((item) => item.id !== packageId);
          await savePackages(supabase, next);
        });
        await deps.recordAdminAuditLog?.(supabase, req.user, {
          action: "mystery_box_package_deleted",
          targetType: "mystery_box_package",
          targetId: packageId
        });
        res.json({ ok: true });
      } catch (err) {
        deps.handleApiError(res, err, "Failed to delete Mystery Box package.");
      }
    }
  );
  router.patch("/admin/orders/:orderId", deps.requireAdmin, async (req, res) => {
    try {
      const admin = req.user;
      const supabase = deps.getSupabase();
      const orderId = sanitizeId(req.params.orderId, "mbo");
      const body = req.body || {};
      const updatedOrder = await withMysteryBoxLock(async () => {
        const [orders, packages] = await Promise.all([
          loadOrders(supabase),
          loadPackages(supabase)
        ]);
        const idx = orders.findIndex((o) => o.id === orderId);
        if (idx === -1) throw new Error("Order not found.");
        const current = orders[idx];
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const next = {
          ...current,
          updatedAt: nowIso
        };
        if (body.markPaid === true && current.paymentStatus !== "verified") {
          if (current.paymentStatus === "refunded" || current.deliveryStatus === "cancelled") {
            throw new Error("Cannot mark a cancelled or refunded order as paid.");
          }
          const pkgIdx = packages.findIndex((p) => p.id === current.packageId);
          if (pkgIdx !== -1 && packages[pkgIdx].stockCount > 0) {
            packages[pkgIdx] = {
              ...packages[pkgIdx],
              stockCount: Math.max(0, packages[pkgIdx].stockCount - 1),
              updatedAt: nowIso
            };
            await savePackages(supabase, packages);
          }
          next.paymentStatus = "verified";
          next.paymentMethod = current.paymentMethod || "upi";
          next.paymentProviderRef = clampStr(body.paymentProviderRef, 0, 120, "") || current.paymentProviderRef || "Confirmed manually by Admin (UPI)";
          next.verifiedAt = nowIso;
          if (next.deliveryStatus === "payment_pending") {
            next.deliveryStatus = "confirmed";
          }
        }
        if (typeof body.deliveryStatus === "string" && VALID_DELIVERY_STATUS.has(body.deliveryStatus)) {
          next.deliveryStatus = body.deliveryStatus;
          if (body.deliveryStatus === "refunded") {
            next.paymentStatus = "refunded";
          }
        }
        if (typeof body.refundReason === "string" && body.refundReason.trim()) {
          next.refundReason = body.refundReason.trim().slice(0, 240);
        }
        if (typeof body.payoutVendorId === "string" && (body.payoutStatus === "pending" || body.payoutStatus === "scheduled" || body.payoutStatus === "paid")) {
          next.vendorFulfillments = (current.vendorFulfillments || []).map(
            (f) => f.vendorId === body.payoutVendorId ? { ...f, payoutStatus: body.payoutStatus, updatedAt: nowIso } : f
          );
        }
        if (Array.isArray(body.overrideAssignedItems)) {
          const reason = clampStr(body.overrideReason, 5, 240);
          if (!reason) {
            throw new Error("An audit reason (min 5 chars) is required to edit assigned contents.");
          }
          const prevSummary = (current.assignedItems || []).map((i) => `${i.productName} x${i.quantity}`).join(", ");
          const cleanItems = body.overrideAssignedItems.slice(0, 20).map((raw, i) => {
            const obj = raw || {};
            return {
              id: sanitizeId(obj.id || `ov-${i + 1}`, "ov"),
              productName: clampStr(obj.productName, 2, 120, "Curated Item"),
              category: clampStr(obj.category, 2, 60, "Bakery"),
              shortDescription: clampStr(obj.shortDescription, 0, 220, ""),
              quantity: Math.max(1, Math.min(50, Math.round(Number(obj.quantity) || 1))),
              unitLabel: clampStr(obj.unitLabel, 1, 30, "pcs"),
              vendorId: clampStr(obj.vendorId, 1, 80, "fmb-central"),
              vendorName: clampStr(obj.vendorName, 2, 100, "Partner Baker"),
              showVendorName: obj.showVendorName !== false,
              image: sanitizeSafeImageRef(obj.image, current.packageImage),
              dietary: obj.dietary === "veg" || obj.dietary === "non-veg" || obj.dietary === "mixed" ? obj.dietary : "eggless",
              allergens: Array.isArray(obj.allergens) ? obj.allergens.filter((a) => typeof a === "string").slice(0, 8) : [],
              bestBefore: clampStr(obj.bestBefore, 2, 80, "48 hours chilled"),
              vendorContributionCostInr: Math.max(
                0,
                Math.round(Number(obj.vendorContributionCostInr) || 0)
              ),
              retailValueInr: Math.max(0, Math.round(Number(obj.retailValueInr) || 0))
            };
          });
          const newSummary = cleanItems.map((i) => `${i.productName} x${i.quantity}`).join(", ");
          const auditEntry = {
            at: nowIso,
            byEmail: admin.email || admin.uid,
            reason,
            previousSummary: prevSummary || "None",
            newSummary
          };
          next.assignedItems = cleanItems;
          next.assignedTotalRetailValueInr = cleanItems.reduce(
            (sum, i) => sum + i.retailValueInr,
            0
          );
          next.vendorCostTotalInr = cleanItems.reduce(
            (sum, i) => sum + i.vendorContributionCostInr,
            0
          );
          next.netProfitInr = next.totalPaidInr - (next.vendorCostTotalInr || 0) - (next.packagingCostInr || 0) - (next.deliveryExpenseInr || 0);
          next.contentsAuditLog = [...current.contentsAuditLog || [], auditEntry];
        }
        orders[idx] = next;
        await saveOrders(supabase, orders);
        return next;
      });
      const auditDetails = [];
      if (body.markPaid === true) auditDetails.push("marked_paid_manual_upi");
      if (typeof body.deliveryStatus === "string") auditDetails.push(`delivery=${body.deliveryStatus}`);
      if (typeof body.payoutVendorId === "string") {
        auditDetails.push(`payout(${body.payoutVendorId})=${String(body.payoutStatus || "")}`);
      }
      if (Array.isArray(body.overrideAssignedItems)) {
        auditDetails.push(`contents_override: ${clampStr(body.overrideReason, 0, 120)}`);
      }
      await deps.recordAdminAuditLog?.(supabase, admin, {
        action: body.markPaid === true ? "mystery_box_marked_paid" : "mystery_box_order_updated",
        targetType: "mystery_box_order",
        targetId: updatedOrder.id,
        targetLabel: updatedOrder.orderRef,
        details: auditDetails.join(" \xB7 ") || "Order updated"
      });
      res.json({ order: updatedOrder });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to update Mystery Box order.");
    }
  });
  router.patch(
    "/admin/submissions/:submissionId",
    deps.requireAdmin,
    async (req, res) => {
      try {
        const supabase = deps.getSupabase();
        const submissionId = sanitizeId(req.params.submissionId, "mbs");
        const body = req.body || {};
        const status = body.status === "approved" || body.status === "rejected" || body.status === "pending" ? body.status : void 0;
        const updated = await withMysteryBoxLock(async () => {
          const list = await loadSubmissions(supabase);
          const idx = list.findIndex((s) => s.id === submissionId);
          if (idx === -1) throw new Error("Submission not found.");
          const next = {
            ...list[idx],
            ...status ? { status } : {},
            ...body.contributionPriceInr !== void 0 ? {
              contributionPriceInr: Math.max(
                10,
                Math.min(5e4, Math.round(Number(body.contributionPriceInr) || 100))
              )
            } : {},
            ...typeof body.adminNote === "string" ? { adminNote: body.adminNote.trim().slice(0, 240) } : {},
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          list[idx] = next;
          await saveSubmissions(supabase, list);
          return next;
        });
        await deps.recordAdminAuditLog?.(supabase, req.user, {
          action: "mystery_box_submission_updated",
          targetType: "mystery_box_submission",
          targetId: submissionId,
          targetLabel: updated.productName,
          details: `status=${updated.status}`
        });
        res.json({ submission: updated });
      } catch (err) {
        deps.handleApiError(res, err, "Failed to update vendor submission.");
      }
    }
  );
  router.put("/admin/marketing", deps.requireAdmin, async (req, res) => {
    try {
      const supabase = deps.getSupabase();
      const m = req.body || {};
      const rawCoupons = Array.isArray(m.coupons) ? m.coupons.slice(0, 25) : [];
      const coupons = rawCoupons.map((raw) => {
        const c = raw || {};
        const code = clampStr(c.code, 3, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        if (!code) return null;
        return {
          code,
          description: clampStr(c.description, 2, 160, "Mystery Box discount"),
          type: c.type === "percent" ? "percent" : "flat",
          value: Math.max(1, Math.min(5e3, Math.round(Number(c.value) || 50))),
          minOrderInr: Math.max(0, Math.min(5e4, Math.round(Number(c.minOrderInr) || 0))),
          maxDiscountInr: Math.max(
            0,
            Math.min(1e4, Math.round(Number(c.maxDiscountInr) || 250))
          ),
          active: c.active !== false,
          ...typeof c.expiresAt === "string" && c.expiresAt.trim() ? { expiresAt: c.expiresAt.trim() } : {}
        };
      }).filter((c) => c !== null);
      const rawUpi = typeof m.upiHandle === "string" ? m.upiHandle.trim() : "";
      if (rawUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,40}$/.test(rawUpi)) {
        return res.status(400).json({
          error: "UPI handle must be in valid handle@bank format (e.g. findmybites@upi)."
        });
      }
      const seasonalEdition = normalizeSeasonalEdition(m.seasonalEdition);
      const editionPreset = MYSTERY_BOX_SEASONAL_PRESETS[seasonalEdition];
      const saved = {
        seasonalEdition,
        campaignHeadline: clampStr(
          m.campaignHeadline,
          4,
          140,
          editionPreset.campaignHeadline
        ),
        campaignSubheading: clampStr(
          m.campaignSubheading,
          6,
          300,
          editionPreset.campaignSubheading
        ),
        campaignTagline: clampStr(
          m.campaignTagline,
          4,
          140,
          editionPreset.campaignTagline
        ),
        seasonalBannerEnabled: Boolean(m.seasonalBannerEnabled),
        seasonalBannerText: clampStr(m.seasonalBannerText, 0, 220, ""),
        corporateBulkWhatsapp: clampStr(
          m.corporateBulkWhatsapp,
          6,
          32,
          DEFAULT_MARKETING_CONFIG.corporateBulkWhatsapp
        ),
        defaultDeliveryFeeInr: Math.max(
          0,
          Math.min(1e3, Math.round(Number(m.defaultDeliveryFeeInr) ?? 79))
        ),
        freeDeliveryAboveInr: Math.max(
          0,
          Math.min(2e4, Math.round(Number(m.freeDeliveryAboveInr) ?? 1999))
        ),
        platformCommissionPercent: Math.max(
          0,
          Math.min(50, Math.round(Number(m.platformCommissionPercent) ?? 18))
        ),
        upiHandle: clampStr(rawUpi, 4, 80, DEFAULT_MARKETING_CONFIG.upiHandle),
        upiMerchantName: clampStr(
          m.upiMerchantName,
          2,
          80,
          DEFAULT_MARKETING_CONFIG.upiMerchantName
        ),
        coupons: coupons.length > 0 ? coupons : DEFAULT_MARKETING_CONFIG.coupons,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await withMysteryBoxLock(async () => {
        await saveMarketing(supabase, saved);
      });
      await deps.recordAdminAuditLog?.(supabase, req.user, {
        action: "mystery_box_marketing_saved",
        targetType: "mystery_box_marketing",
        targetId: "marketing",
        targetLabel: `Edition: ${saved.seasonalEdition}`,
        details: `coupons=${saved.coupons.length} \xB7 commission=${saved.platformCommissionPercent}%`
      });
      res.json({ marketing: saved });
    } catch (err) {
      deps.handleApiError(res, err, "Failed to save Mystery Box marketing settings.");
    }
  });
}

// api/_lib/razorpayApi.ts
import crypto4 from "crypto";

// src/data/boxAndBiteCatalog.ts
var BOXBITE_IMAGES = {
  heroEditorial: "/src/assets/images/boxbite_hero_editorial_1795424832776.webp",
  onboardingWelcome: "/src/assets/images/boxbite_onboarding_welcome_1795424832358.webp",
  boardroomMeals: "/src/assets/images/boxbite_boardroom_meals_1795424831611.webp",
  festiveHamper: "/src/assets/images/boxbite_festive_hamper_1795424832041.webp",
  chocolateCookies: "/src/assets/images/boxbite_chocolate_cookies_1795424831679.webp",
  snackboxGifting: "/src/assets/images/vendor_snackbox_gifting_1795195513732.webp",
  mithaiChocolates: "/src/assets/images/cat_mithai_chocolates_1795198470485.webp",
  artisanDesserts: "/src/assets/images/vendor_artisan_desserts_1795190928902.webp",
  gourmetCatering: "/src/assets/images/vendor_gourmet_catering_1795190931142.webp"
};
var CORPORATE_CATEGORIES = [
  {
    id: "welcome-onboarding",
    name: "Employee Welcome / Onboarding Boxes",
    shortName: "Welcome & Onboarding",
    description: "Day-one desk hampers crafted with clean-label snacks, gourmet biscuits, and your company welcome letter.",
    typicalMoq: "10+ boxes (Single sample available)",
    dietarySummary: "100% Vegetarian",
    image: BOXBITE_IMAGES.onboardingWelcome
  },
  {
    id: "employee-appreciation",
    name: "Employee Appreciation & Milestone Gifts",
    shortName: "Appreciation & Milestones",
    description: "Work-anniversary, promotion, and quarter-close keepsake boxes with custom printed leadership notes.",
    typicalMoq: "10+ boxes",
    dietarySummary: "Vegetarian & Eggless options",
    image: BOXBITE_IMAGES.heroEditorial
  },
  {
    id: "executive-client",
    name: "Executive Client Gifting Hampers",
    shortName: "Executive Client Hampers",
    description: "Architectural rigid trunks curated with single-origin chocolates, spiced cashews, and single-estate tea tins.",
    typicalMoq: "10+ trunks",
    dietarySummary: "Vegetarian",
    image: BOXBITE_IMAGES.festiveHamper
  },
  {
    id: "conference-townhall",
    name: "Conference & Townhall Snack Boxes",
    shortName: "Conference & Townhall",
    description: "Spill-proof individual snack kits engineered for seamless auditorium, offsite, and panel distribution.",
    typicalMoq: "25+ boxes",
    dietarySummary: "Vegetarian",
    image: BOXBITE_IMAGES.snackboxGifting
  },
  {
    id: "boardroom-meals",
    name: "Meeting & Boardroom Meal Boxes",
    shortName: "Boardroom Meal Boxes",
    description: "Hot, compartmentalised executive lunch & working-dinner boxes with clear Vegetarian and Non-Vegetarian seals.",
    typicalMoq: "10+ boxes",
    dietarySummary: "Vegetarian & Non-Vegetarian",
    image: BOXBITE_IMAGES.boardroomMeals
  },
  {
    id: "festive-hampers",
    name: "Festive Corporate Hampers (Diwali, New Year, etc.)",
    shortName: "Festive Hampers",
    description: "Diwali, New Year, and harvest gifting collections balancing artisanal Indian mithai with modern confections.",
    typicalMoq: "15+ hampers",
    dietarySummary: "100% Vegetarian",
    image: BOXBITE_IMAGES.mithaiChocolates
  },
  {
    id: "bulk-chocolates-cookies",
    name: "Bulk Chocolate & Cookie Gift Boxes",
    shortName: "Chocolates & Cookies",
    description: "Small-batch bonbons, cardamom butter shortbread, and walnut brownies packed in foil-ready rigid boxes.",
    typicalMoq: "15+ boxes",
    dietarySummary: "Eggless & Classic",
    image: BOXBITE_IMAGES.chocolateCookies
  }
];
var CORPORATE_BOX_PRODUCTS = [
  {
    id: "bb-welcome-day-one",
    slug: "first-day-atelier-welcome-box",
    sku: "BB-ONB-01",
    name: "The First-Day Atelier Welcome Box",
    categoryId: "welcome-onboarding",
    categoryName: "Employee Welcome / Onboarding Boxes",
    subtitle: "Masala chai biscuits, roasted California almonds, single-origin dark squares & custom welcome card",
    description: "Designed for HR and People Ops teams welcoming new hires across India. Presented in a deep chocolate-brown magnetic lid box with your brand sleeve and personalized Day-One welcome note.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian",
    servingsInfo: "Curated for 1 recipient (4 full-sized snacks)",
    netWeightOrCount: "420g net \xB7 4 artisanal components",
    moqSingleSample: true,
    moqBulk: 10,
    samplePriceInr: 1290,
    bulkStartingPriceInr: 1090,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.onboardingWelcome,
    gallery: [BOXBITE_IMAGES.onboardingWelcome, BOXBITE_IMAGES.heroEditorial],
    contents: [
      "Hand-rolled Masala Chai Shortbread Cookies (120g sealed pouch)",
      "Slow-Roasted Sea-Salt & Pepper Almonds (100g kraft tin)",
      "70% Idukki Single-Origin Dark Chocolate Squares (8 pcs)",
      "Custom 350 GSM Welcome Letter Card with HR / CEO signature print"
    ],
    tiers: [
      { id: "sample", label: "Single Sample Box", minQty: 1, maxQty: 1, unitPriceInr: 1290, note: "Illustrative demo sample rate" },
      { id: "pack-10", label: "Team Pack (10\u201349 boxes)", minQty: 10, maxQty: 49, unitPriceInr: 1150, note: "Includes custom logo belly sleeve" },
      { id: "pack-50", label: "Enterprise Batch (50+ boxes)", minQty: 50, unitPriceInr: 1090, note: "Includes foil sleeve + welcome card" }
    ],
    variants: [
      {
        id: "veg-eggless",
        label: "100% Vegetarian \xB7 Eggless Bakes",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Prepared with eggless shortbread and pure dark chocolate."
      },
      {
        id: "veg-jaggery",
        label: "100% Vegetarian \xB7 Jaggery Sweetened Edition",
        dietary: "veg",
        priceDeltaInr: 90,
        contentsNote: "Substitutes refined sugar biscuits with millet-jaggery cookies."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: true,
      printedWelcomeCard: true,
      foilStampingMinQty: 25
    },
    disclosures: {
      ingredientsPlaceholder: "Sample component list: whole wheat flour, butter, Assam spice blend, roasted almonds, cocoa solids, cane sugar, cocoa butter, milk solids (varies by batch). Final kitchen ingredient sheet provided with confirmed order.",
      allergensPlaceholder: "Contains tree nuts (almonds), dairy, and wheat/gluten. Prepared in a facility that handles peanuts, sesame, and soy. Do not rely on demo labels for severe allergies\u2014request batch-specific allergen sheet before dispatch.",
      shelfLifeAndStorage: "Dry snacks & chocolates best enjoyed within 21 days when stored in a cool, dry place away from direct sunlight (below 24\xB0C).",
      deliveryTimeline: "Single sample dispatches in 2\u20134 business days. Branded bulk batches of 10\u2013250 boxes ship in 5\u20138 business days after sleeve artwork approval."
    }
  },
  {
    id: "bb-boardroom-executive-meal",
    slug: "boardroom-executive-lunch-box",
    sku: "BB-MEL-02",
    name: "Executive Boardroom Compartmentalised Meal Box",
    categoryId: "boardroom-meals",
    categoryName: "Meeting & Boardroom Meal Boxes",
    subtitle: "Four-course plated executive working lunch in spill-proof warm kraft & espresso compartments",
    description: "Built for leadership offsites, investor meetings, and client lunches where messy takeout containers undermine the room. Clearly sealed Vegetarian and Non-Vegetarian editions with wooden cutlery and hand wipes.",
    dietary: "mixed",
    dietaryBadgeText: "Veg & Non-Veg Options",
    servingsInfo: "1 full executive meal per box",
    netWeightOrCount: "580g\u2013640g complete hot meal",
    moqSingleSample: true,
    moqBulk: 10,
    samplePriceInr: 680,
    bulkStartingPriceInr: 560,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.boardroomMeals,
    gallery: [BOXBITE_IMAGES.boardroomMeals, BOXBITE_IMAGES.gourmetCatering],
    contents: [
      "Charred Starter Skewers (Saffron Paneer Tikka for Veg / Murgh Malai Tikka for Non-Veg)",
      "Fragrant Jeera & Coriander Basmati Pulao",
      "2 Mini Flaky Malabar Parathas + Slow-Simmered Dal Tadka Bowl",
      "Mint-Coriander Chutney + Chilled Pistachio Phirni Cup"
    ],
    tiers: [
      { id: "sample", label: "Single Tasting Box (Metro Only)", minQty: 1, maxQty: 1, unitPriceInr: 680, note: "Sample tasting rate (demo)" },
      { id: "pack-10", label: "Boardroom Set (10\u201329 boxes)", minQty: 10, maxQty: 29, unitPriceInr: 610, note: "Includes dietary seal stickers" },
      { id: "pack-30", label: "Townhall Meal Batch (30+ boxes)", minQty: 30, unitPriceInr: 560, note: "Custom printed meeting agenda sleeve" }
    ],
    variants: [
      {
        id: "veg-paneer",
        label: "Vegetarian \xB7 Saffron Paneer & Dal Executive Meal",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Clearly green-dot sealed \xB7 Saffron Paneer Tikka + Dal Tadka + Pulao + Phirni."
      },
      {
        id: "nonveg-murgh",
        label: "Non-Vegetarian \xB7 Murgh Malai & Dal Executive Meal",
        dietary: "non-veg",
        priceDeltaInr: 110,
        contentsNote: "Clearly brown-dot sealed \xB7 Murgh Malai Tikka + Dal Tadka + Pulao + Phirni."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: false,
      printedWelcomeCard: true,
      foilStampingMinQty: 50
    },
    disclosures: {
      ingredientsPlaceholder: "Freshly prepared Indian kitchen meal: cottage cheese or chicken, basmati rice, lentils, wheat paratha, dairy cream, clarified butter, whole spices, pistachios. Exact kitchen menu confirmed per city hub.",
      allergensPlaceholder: "Contains dairy, wheat/gluten, and tree nuts (pistachios/almonds). Non-Veg variant contains poultry. Kitchen handles sesame and mustard.",
      shelfLifeAndStorage: "Fresh hot meal box \u2014 consume within 2 hours of scheduled boardroom delivery for optimal temperature and food safety.",
      deliveryTimeline: "Same-city hot dispatch only (Hyderabad, Mumbai, Bengaluru, Delhi NCR). Requires minimum 24\u201348 hours advance scheduling."
    }
  },
  {
    id: "bb-festive-grand-trunk",
    slug: "kaveri-festive-keepsake-trunk",
    sku: "BB-FST-03",
    name: "The Kaveri Festive Keepsake Trunk",
    categoryId: "festive-hampers",
    categoryName: "Festive Corporate Hampers (Diwali, New Year, etc.)",
    subtitle: "Keepsake linen-finish trunk with artisanal kaju katli, chocolate bark, pecan brittle & Darjeeling tea",
    description: "A signature Diwali and New Year executive hamper pairing traditional Indian mithai craft with contemporary chocolate and single-estate tea, finished in a reusable brass-clasp keepsake trunk.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian",
    servingsInfo: "Shares across 3\u20134 people",
    netWeightOrCount: "780g net \xB7 Brass-clasp keepsake trunk",
    moqSingleSample: true,
    moqBulk: 15,
    samplePriceInr: 2650,
    bulkStartingPriceInr: 2290,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.festiveHamper,
    gallery: [BOXBITE_IMAGES.festiveHamper, BOXBITE_IMAGES.mithaiChocolates],
    contents: [
      "Kesar Kaju Katli Selection Box (250g \xB7 Saffron & Cashew)",
      "Roasted Pistachio & Rose Petal Dark Chocolate Bark (120g)",
      "Caramelised Spiced Pecan Brittle Jar (150g)",
      "First-Flush Darjeeling Loose Leaf Tea Tin (100g) + Brass Greeting Tag"
    ],
    tiers: [
      { id: "sample", label: "Single Executive Sample", minQty: 1, maxQty: 1, unitPriceInr: 2650, note: "Illustrative demo sample rate" },
      { id: "pack-15", label: "Corporate Batch (15\u201349 trunks)", minQty: 15, maxQty: 49, unitPriceInr: 2450, note: "Includes custom brand ribbon & tag" },
      { id: "pack-50", label: "Enterprise Festive Run (50+ trunks)", minQty: 50, unitPriceInr: 2290, note: "Includes brass foil crest & multi-city split" }
    ],
    variants: [
      {
        id: "veg-classic",
        label: "100% Vegetarian \xB7 Classic Diwali & New Year Edition",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Kesar Kaju Katli, Dark Bark, Pecan Brittle & Darjeeling Tea."
      },
      {
        id: "veg-low-sugar",
        label: "100% Vegetarian \xB7 Date-Sweetened Mithai Substitute",
        dietary: "veg",
        priceDeltaInr: 180,
        contentsNote: "Replaces Kaju Katli with Anjeer & Pistachio Date Bites."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: true,
      printedWelcomeCard: true,
      foilStampingMinQty: 25
    },
    disclosures: {
      ingredientsPlaceholder: "Sample composition: cashews, saffron, dark chocolate (cocoa mass, sugar, cocoa butter), pecans, rose petals, pistachios, Assam/Darjeeling black tea leaves.",
      allergensPlaceholder: "Contains tree nuts (cashews, pistachios, pecans) and may contain traces of milk and soy. Not certified allergen-free.",
      shelfLifeAndStorage: "Sweets best consumed within 14 days; tea and chocolate bark keep up to 45 days in cool storage (18\u201322\xB0C).",
      deliveryTimeline: "Sample ships in 3\u20134 business days. Festive bulk orders require 7\u201310 business days prior to peak Diwali / New Year dispatch windows."
    }
  },
  {
    id: "bb-bulk-praline-cookie-coffret",
    slug: "atelier-chocolate-cookie-coffret",
    sku: "BB-CHC-04",
    name: "Atelier Chocolate & Shortbread Coffret",
    categoryId: "bulk-chocolates-cookies",
    categoryName: "Bulk Chocolate & Cookie Gift Boxes",
    subtitle: "Hazelnut dark pralines, cardamom butter shortbread & espresso walnut brownies in rigid dividers",
    description: "Ideal for client thank-yous, webinar speaker gifts, and festive team treats. Hand-packed in a chocolate-toned rigid box with precision dividers that keep every bonbon intact across courier transit.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian (Eggless Option)",
    servingsInfo: "18 individual bites per box",
    netWeightOrCount: "460g net \xB7 18-piece divided coffret",
    moqSingleSample: true,
    moqBulk: 15,
    samplePriceInr: 1180,
    bulkStartingPriceInr: 960,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.chocolateCookies,
    gallery: [BOXBITE_IMAGES.chocolateCookies, BOXBITE_IMAGES.artisanDesserts],
    contents: [
      "Roasted Hazelnut Dark Chocolate Bonbons (8 pcs)",
      "Green Cardamom Pure Butter Shortbread Rounds (5 pcs)",
      "Espresso & Walnut Fudge Brownie Squares (5 pcs)"
    ],
    tiers: [
      { id: "sample", label: "Single Sample Box", minQty: 1, maxQty: 1, unitPriceInr: 1180, note: "Illustrative demo sample rate" },
      { id: "pack-15", label: "Team Pack (15\u201349 boxes)", minQty: 15, maxQty: 49, unitPriceInr: 1040, note: "Custom belly sleeve included" },
      { id: "pack-50", label: "Bulk Gifting (50+ boxes)", minQty: 50, unitPriceInr: 960, note: "Foil lid seal + bulk courier dispatch" }
    ],
    variants: [
      {
        id: "veg-eggless",
        label: "100% Vegetarian \xB7 All-Eggless Edition",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "All shortbread and espresso walnut brownies baked 100% eggless."
      },
      {
        id: "veg-classic",
        label: "Vegetarian \xB7 Classic Patisserie Brownies",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Classic fudgy brownie batch (contains egg); pralines & shortbread remain eggless."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: true,
      printedWelcomeCard: true,
      foilStampingMinQty: 30
    },
    disclosures: {
      ingredientsPlaceholder: "Sample ingredients: couverture dark chocolate, roasted hazelnuts, cultured butter, refined wheat flour, Malabar green cardamom, walnuts, cocoa powder, espresso.",
      allergensPlaceholder: "Contains tree nuts (hazelnuts, walnuts), dairy, wheat/gluten, and soy lecithin. Classic variant contains egg.",
      shelfLifeAndStorage: "Chocolates & shortbread keep 21 days in AC room temperature; brownies best enjoyed within 7 days.",
      deliveryTimeline: "2\u20134 business days for samples; 5\u20137 business days for branded bulk runs with insulated summer gel-pack options."
    }
  },
  {
    id: "bb-executive-client-grand",
    slug: "grand-atelier-client-collection",
    sku: "BB-EXC-05",
    name: "The Grand Atelier Client Collection",
    categoryId: "executive-client",
    categoryName: "Executive Client Gifting Hampers",
    subtitle: "Curated signature hamper with pistachio rose barfi, glass nut jars, bonbons & cardamom cookies",
    description: "Our flagship client appreciation box designed to sit on an executive desk. Pairs Indian heritage flavours\u2014pistachio rose barfi and spiced cashews\u2014with Belgian-style bonbons in an architectural cream-and-espresso box.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian",
    servingsInfo: "Shares across 4\u20135 guests",
    netWeightOrCount: "840g net \xB7 Multi-compartment rigid box",
    moqSingleSample: true,
    moqBulk: 10,
    samplePriceInr: 2350,
    bulkStartingPriceInr: 1990,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.heroEditorial,
    gallery: [BOXBITE_IMAGES.heroEditorial, BOXBITE_IMAGES.festiveHamper],
    contents: [
      "Artisanal Gold-Leaf & Spiced Dark Chocolate Bonbons (12 pcs)",
      "Pistachio & Dried Rose Petal Barfi Squares (6 pcs)",
      "Hexagonal Cardamom & Pistachio Butter Cookies (120g)",
      "2 Corked Glass Jars: Spiced Pepper Cashews & Honey-Roasted Almonds"
    ],
    tiers: [
      { id: "sample", label: "Single Client Sample", minQty: 1, maxQty: 1, unitPriceInr: 2350, note: "Illustrative demo sample rate" },
      { id: "pack-10", label: "Retainer Batch (10\u201339 boxes)", minQty: 10, maxQty: 39, unitPriceInr: 2150, note: "Includes satin ribbon & custom sleeve" },
      { id: "pack-40", label: "Leadership Run (40+ boxes)", minQty: 40, unitPriceInr: 1990, note: "Includes individual client courier dispatch" }
    ],
    variants: [
      {
        id: "veg-standard",
        label: "100% Vegetarian \xB7 Signature Assortment",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Full signature selection with pistachio barfi, bonbons, cookies & dual nut jars."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: true,
      printedWelcomeCard: true,
      foilStampingMinQty: 20
    },
    disclosures: {
      ingredientsPlaceholder: "Sample ingredients: pistachios, cashews, almonds, khoya/milk solids, dark chocolate, edible rose petals, butter, wheat flour, whole cardamom.",
      allergensPlaceholder: "Contains tree nuts (pistachios, cashews, almonds), dairy, wheat/gluten, and soy. Batch-specific nutritional chart supplied with final quotation.",
      shelfLifeAndStorage: "Enjoy pistachio barfi within 10 days; cookies, bonbons & sealed nut jars keep up to 28 days in cool dry storage.",
      deliveryTimeline: "Sample ships in 2\u20134 business days. Multi-address client dispatches take 5\u20138 business days after recipient CSV verification."
    }
  },
  {
    id: "bb-conference-townhall-kit",
    slug: "townhall-all-hands-snack-box",
    sku: "BB-CNF-06",
    name: "Townhall & Conference Break Box",
    categoryId: "conference-townhall",
    categoryName: "Conference & Townhall Snack Boxes",
    subtitle: "Neatly portioned savoury & sweet break kit built for auditorium seats & hybrid team meets",
    description: "Eliminate buffet bottlenecks at all-hands meetings, hackathons, and offsites. Each guest receives an individually sealed, zero-spill box with balanced savoury, sweet, and cold-brew or spiced chai pairings.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian",
    servingsInfo: "1 individual attendee break box",
    netWeightOrCount: "290g net \xB7 Individual carry box",
    moqSingleSample: true,
    moqBulk: 25,
    samplePriceInr: 520,
    bulkStartingPriceInr: 430,
    isDemoPrice: true,
    featured: false,
    image: BOXBITE_IMAGES.snackboxGifting,
    gallery: [BOXBITE_IMAGES.snackboxGifting, BOXBITE_IMAGES.onboardingWelcome],
    contents: [
      "Baked Methi & Jeera Khakhra Crisps with Mint Dip (75g)",
      "Roasted Makhana & Peri-Peri Cashew Mix (50g)",
      "Dark Chocolate Oatmeal Cookie (2 pcs)",
      "Single-Serve Cold Brew / Spiced Cardamom Iced Tea Bottle (200ml)"
    ],
    tiers: [
      { id: "sample", label: "Single Sample Box", minQty: 1, maxQty: 1, unitPriceInr: 520, note: "Illustrative demo sample rate" },
      { id: "pack-25", label: "Conference Pack (25\u201399 boxes)", minQty: 25, maxQty: 99, unitPriceInr: 465, note: "Includes event hashtag sticker seal" },
      { id: "pack-100", label: "Townhall Bulk (100+ boxes)", minQty: 100, unitPriceInr: 430, note: "Custom event agenda card + single drop" }
    ],
    variants: [
      {
        id: "veg-coffee",
        label: "100% Vegetarian \xB7 With Cold Brew Coffee",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Paired with 200ml glass-bottled Arabica cold brew."
      },
      {
        id: "veg-chai",
        label: "100% Vegetarian \xB7 With Spiced Iced Chai",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Paired with 200ml Assam cardamom iced chai."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: false,
      printedWelcomeCard: true,
      foilStampingMinQty: 100
    },
    disclosures: {
      ingredientsPlaceholder: "Sample ingredients: whole wheat, fenugreek leaves, fox nuts (makhana), cashews, oats, dark chocolate, cold-pressed oil, brewed coffee or tea.",
      allergensPlaceholder: "Contains wheat/gluten and tree nuts (cashews). May contain traces of dairy, soy, and sesame.",
      shelfLifeAndStorage: "Best consumed within 3 days of delivery; keep bottled beverage chilled prior to event distribution.",
      deliveryTimeline: "Scheduled morning drop-off across major Indian metros with 72 hours advance confirmation."
    }
  },
  {
    id: "bb-milestone-appreciation-box",
    slug: "milestone-gratitude-atelier-box",
    sku: "BB-APP-07",
    name: "Milestone & Appreciation Keepsake Box",
    categoryId: "employee-appreciation",
    categoryName: "Employee Appreciation & Milestone Gifts",
    subtitle: "Work-anniversary & recognition gift box with roasted nuts, brownies & custom milestone card",
    description: "Celebrate 1-year, 3-year, and 5-year work anniversaries or sprint wins with a tactile keepsake box tailored around genuine craftsmanship rather than generic corporate merch.",
    dietary: "veg",
    dietaryBadgeText: "100% Vegetarian",
    servingsInfo: "Curated for 1\u20132 recipients",
    netWeightOrCount: "540g net \xB7 5 artisanal picks",
    moqSingleSample: true,
    moqBulk: 10,
    samplePriceInr: 1590,
    bulkStartingPriceInr: 1340,
    isDemoPrice: true,
    featured: true,
    image: BOXBITE_IMAGES.artisanDesserts,
    gallery: [BOXBITE_IMAGES.artisanDesserts, BOXBITE_IMAGES.heroEditorial],
    contents: [
      "Sea-Salt & Caramel Pecan Brownie Bites (4 pcs)",
      "Spiced Peri-Peri & Herb Roasted Cashews Jar (110g)",
      "Saffron & Almond Florentine Thins (100g)",
      "Artisanal Milk & Dark Chocolate Truffle Trio (6 pcs)",
      "Custom Foil-Framed Milestone Appreciation Card"
    ],
    tiers: [
      { id: "sample", label: "Single Sample Box", minQty: 1, maxQty: 1, unitPriceInr: 1590, note: "Illustrative demo sample rate" },
      { id: "pack-10", label: "Department Pack (10\u201349 boxes)", minQty: 10, maxQty: 49, unitPriceInr: 1440, note: "Includes custom card & satin ribbon" },
      { id: "pack-50", label: "Org-Wide Run (50+ boxes)", minQty: 50, unitPriceInr: 1340, note: "Supports pan-India home address delivery" }
    ],
    variants: [
      {
        id: "veg-eggless",
        label: "100% Vegetarian \xB7 Eggless Celebration Edit",
        dietary: "veg",
        priceDeltaInr: 0,
        contentsNote: "Prepared completely eggless with custom milestone note."
      }
    ],
    customisationSupported: {
      logoBellySleeve: true,
      ribbonChoice: true,
      printedWelcomeCard: true,
      foilStampingMinQty: 20
    },
    disclosures: {
      ingredientsPlaceholder: "Sample ingredients: almonds, cashews, pecans, Belgian dark/milk chocolate, saffron, honey, butter, wheat flour, cocoa solids.",
      allergensPlaceholder: "Contains tree nuts (almonds, cashews, pecans), dairy, wheat/gluten, and soy.",
      shelfLifeAndStorage: "Best consumed within 14 days in cool ambient storage.",
      deliveryTimeline: "Dispatches in 4\u20137 business days; individual home delivery tracking links shared for remote teams."
    }
  }
];
var BOX_BUILDER_ITEMS = [
  {
    id: "bb-item-cashews",
    name: "Black Pepper & Curry Leaf Roasted Cashews",
    group: "Roasted Nuts",
    portion: "90g glass jar",
    dietary: "veg",
    priceInr: 240,
    available: true,
    note: "Slow-roasted whole W240 Goan cashews"
  },
  {
    id: "bb-item-almonds",
    name: "Himalayan Pink Salt & Rosemary Almonds",
    group: "Roasted Nuts",
    portion: "90g kraft tin",
    dietary: "veg",
    priceInr: 220,
    available: true,
    note: "Crisp oven-toasted Californian almonds"
  },
  {
    id: "bb-item-pistachios",
    name: "Saffron & Cardamom Glazed Pistachios",
    group: "Roasted Nuts",
    portion: "85g glass jar",
    dietary: "veg",
    priceInr: 290,
    available: false,
    unavailableReason: "Seasonal batch restocking",
    note: "Small-batch Kashmiri saffron glaze"
  },
  {
    id: "bb-item-makhana",
    name: "Tandoori Masala Roasted Makhana",
    group: "Snacks & Savouries",
    portion: "45g sealed pack",
    dietary: "veg",
    priceInr: 130,
    available: true,
    note: "Light popped lotus seeds tossed in ghee & spice"
  },
  {
    id: "bb-item-khakhra",
    name: "Crisp Methi & Jeera Mini Khakhras",
    group: "Snacks & Savouries",
    portion: "75g vacuum pouch",
    dietary: "veg",
    priceInr: 115,
    available: true,
    note: "Artisanal Gujarati flat crisps"
  },
  {
    id: "bb-item-lavash",
    name: "Sesame Seed Lavash & Herb Dip Pack",
    group: "Snacks & Savouries",
    portion: "80g pack",
    dietary: "veg",
    priceInr: 145,
    available: true,
    note: "Crisp flatbread shards with roasted garlic dip"
  },
  {
    id: "bb-item-bonbons",
    name: "70% Idukki Dark Chocolate Bonbons (6 pcs)",
    group: "Artisanal Chocolates",
    portion: "85g tray",
    dietary: "veg",
    priceInr: 280,
    available: true,
    note: "Single-origin Kerala cacao ganache"
  },
  {
    id: "bb-item-bark",
    name: "Pistachio, Cranberry & Sea Salt Bark",
    group: "Artisanal Chocolates",
    portion: "100g slab",
    dietary: "veg",
    priceInr: 260,
    available: true,
    note: "Hand-tempered dark chocolate slab"
  },
  {
    id: "bb-item-praline-truffle",
    name: "Roasted Hazelnut Praline Truffles (4 pcs)",
    group: "Artisanal Chocolates",
    portion: "65g tray",
    dietary: "veg",
    priceInr: 250,
    available: true,
    note: "Crisp feuilletine & hazelnut gianduja"
  },
  {
    id: "bb-item-chai-cookies",
    name: "Masala Chai Spiced Shortbread Cookies",
    group: "Cookies & Brownies",
    portion: "100g pouch (6 pcs)",
    dietary: "veg",
    priceInr: 165,
    available: true,
    note: "Eggless cultured butter shortbread"
  },
  {
    id: "bb-item-brownie",
    name: "Espresso Walnut Fudge Brownie Square (2 pcs)",
    group: "Cookies & Brownies",
    portion: "110g sealed pair",
    dietary: "veg",
    priceInr: 195,
    available: true,
    note: "Rich 55% dark chocolate brownie (eggless)"
  },
  {
    id: "bb-item-nankhatai",
    name: "Almond & Cardamom Heritage Nankhatai",
    group: "Cookies & Brownies",
    portion: "100g box (6 pcs)",
    dietary: "veg",
    priceInr: 160,
    available: true,
    note: "Ghee-baked melt-in-mouth Indian cookies"
  },
  {
    id: "bb-item-darjeeling-tea",
    name: "First-Flush Darjeeling Loose Leaf Tin",
    group: "Beverages",
    portion: "50g keepsake tin",
    dietary: "veg",
    priceInr: 240,
    available: true,
    note: "Floral single-estate spring harvest"
  },
  {
    id: "bb-item-coldbrew",
    name: "Chikmagalur Arabica Cold Brew Bottle",
    group: "Beverages",
    portion: "200ml glass bottle",
    dietary: "veg",
    priceInr: 175,
    available: true,
    note: "Unsweetened slow-steeped estate roast"
  },
  {
    id: "bb-item-hotchoc",
    name: "Spiced Cinnamon Drinking Chocolate Mix",
    group: "Beverages",
    portion: "100g kraft pouch",
    dietary: "veg",
    priceInr: 210,
    available: false,
    unavailableReason: "Back in stock next week",
    note: "Real shaved dark chocolate with Ceylon cinnamon"
  }
];
var BUILT_IN_BOXBITE_PRODUCT_IDS = new Set(
  CORPORATE_BOX_PRODUCTS.map((p) => p.id)
);
var BUILT_IN_BOXBITE_BUILDER_ITEM_IDS = new Set(
  BOX_BUILDER_ITEMS.map((i) => i.id)
);

// api/_lib/rateLimit.ts
import crypto3 from "crypto";
var fallbackBuckets = /* @__PURE__ */ new Map();
function extractClientIp(headers, fallbackIp) {
  const xff = headers?.["x-forwarded-for"];
  const raw = (typeof xff === "string" ? xff.split(",")[0].trim() : Array.isArray(xff) && xff[0] ? String(xff[0]).split(",")[0].trim() : "") || (typeof headers?.["x-real-ip"] === "string" ? headers["x-real-ip"].trim() : "") || fallbackIp || "unknown";
  return raw.slice(0, 80);
}
function hashRateLimitKey(namespace, identifier) {
  const digest = crypto3.createHash("sha256").update(`${namespace}:${identifier}`).digest("hex").slice(0, 32);
  return `${namespace}:${digest}`;
}
async function checkServerlessRateLimit(supabase, bucketKey, windowSeconds, maxRequests) {
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc("increment_rate_limit", {
        p_bucket_key: bucketKey,
        p_window_seconds: windowSeconds,
        p_max_requests: maxRequests
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0];
        return {
          allowed: row.allowed !== false,
          currentCount: Number(row.current_count) || 1,
          retryAfterSeconds: Number(row.retry_after_seconds) || windowSeconds
        };
      }
      if (error) {
        console.warn("[RateLimit RPC fallback]:", error.message);
      }
    } catch (err) {
      console.warn("[RateLimit RPC exception]:", err instanceof Error ? err.message : err);
    }
  }
  const now = Date.now();
  const windowMs = windowSeconds * 1e3;
  const entry = fallbackBuckets.get(bucketKey);
  if (!entry || now - entry.windowStartMs >= windowMs) {
    fallbackBuckets.set(bucketKey, { windowStartMs: now, count: 1 });
    if (fallbackBuckets.size > 5e3) {
      fallbackBuckets.clear();
    }
    return { allowed: true, currentCount: 1, retryAfterSeconds: windowSeconds };
  }
  entry.count += 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((entry.windowStartMs + windowMs - now) / 1e3));
  return {
    allowed: entry.count <= maxRequests,
    currentCount: entry.count,
    retryAfterSeconds
  };
}

// api/_lib/razorpayApi.ts
var RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
var BUSINESS_PLAN_PRICING_INR = {
  monthly: 299,
  foundingMonthly: 199,
  annual: 2990
};
var FOUNDING_VENDOR_LIMIT = 50;
var FREE_TRIAL_DAYS = 30;
var ENTITLED_SUB_STATUSES = /* @__PURE__ */ new Set(["authenticated", "active"]);
var TERMINATED_SUB_STATUSES = /* @__PURE__ */ new Set(["cancelled", "completed", "expired", "halted"]);
function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const mode = keyId.startsWith("rzp_live_") ? "live" : "test";
  return {
    keyId,
    keySecret,
    webhookSecret,
    mode,
    configured: Boolean(keyId && keySecret)
  };
}
function sanitizeId2(raw) {
  return String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}
function sanitizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return "";
}
function sanitizeEmail(raw) {
  const email = String(raw || "").trim().toLowerCase().slice(0, 120);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}
async function razorpayRequest(path2, options = {}) {
  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    throw Object.assign(
      new Error(
        "Razorpay is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets."
      ),
      { status: 503 }
    );
  }
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString("base64");
  const resp = await fetch(`${RAZORPAY_API_BASE}${path2}`, {
    method: options.method || "GET",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json"
    },
    ...options.body !== void 0 ? { body: JSON.stringify(options.body) } : {}
  });
  const text = await resp.text();
  let parsed = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: { description: text } };
    }
  }
  if (!resp.ok) {
    const errObj = parsed.error && typeof parsed.error === "object" ? parsed.error : {};
    const rzpMsg = typeof errObj.description === "string" && errObj.description.trim() ? errObj.description.trim() : typeof errObj.reason === "string" && errObj.reason.trim() ? errObj.reason.trim() : `Razorpay API error (${resp.status})`;
    const rzpCode = typeof errObj.code === "string" && errObj.code.trim() ? ` [${errObj.code.trim()}]` : "";
    throw Object.assign(new Error(`${rzpMsg}${rzpCode}`), {
      status: resp.status === 401 ? 401 : resp.status >= 400 && resp.status < 500 ? 400 : 502
    });
  }
  return parsed;
}
function verifyRazorpayHmac(payload, signature, secret) {
  if (!payload || !signature || !secret) return false;
  const cleanSig = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanSig)) return false;
  const expected = crypto4.createHmac("sha256", secret).update(payload).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const providedBuf = Buffer.from(cleanSig, "hex");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto4.timingSafeEqual(expectedBuf, providedBuf);
}
function rowToSubscriptionRecord(row) {
  return {
    subscriptionId: String(row.subscription_id || ""),
    planId: String(row.plan_id || ""),
    shortUrl: typeof row.short_url === "string" && row.short_url ? row.short_url : void 0,
    vendorId: String(row.vendor_id || ""),
    vendorName: String(row.vendor_name || ""),
    ownerUid: String(row.owner_uid || ""),
    customerName: String(row.customer_name || ""),
    customerEmail: String(row.customer_email || ""),
    customerPhone: String(row.customer_phone || ""),
    billingCycle: row.billing_cycle === "annual" ? "annual" : "monthly",
    pricingTier: row.pricing_tier === "founding" ? "founding" : "regular",
    amountInr: Number(row.amount_inr) || 0,
    freeTrialDays: Number(row.free_trial_days) || 0,
    trialEndsAt: typeof row.trial_ends_at === "string" && row.trial_ends_at ? row.trial_ends_at : void 0,
    currentPeriodEnd: typeof row.current_period_end === "string" && row.current_period_end ? row.current_period_end : void 0,
    paidCount: Number(row.paid_count) || 0,
    status: String(row.status || "created").toLowerCase(),
    mode: row.mode === "live" ? "live" : "test",
    razorpayPaymentId: typeof row.razorpay_payment_id === "string" && row.razorpay_payment_id ? row.razorpay_payment_id : void 0,
    nextChargeAt: typeof row.next_charge_at === "string" && row.next_charge_at ? row.next_charge_at : void 0,
    lastWebhookEvent: typeof row.last_webhook_event === "string" && row.last_webhook_event ? row.last_webhook_event : void 0,
    createdAt: String(row.created_at || (/* @__PURE__ */ new Date()).toISOString()),
    updatedAt: String(row.updated_at || (/* @__PURE__ */ new Date()).toISOString())
  };
}
function rowToPgOrderRecord(row) {
  return {
    orderId: String(row.order_id || ""),
    razorpayOrderId: String(row.razorpay_order_id || ""),
    razorpayPaymentId: typeof row.razorpay_payment_id === "string" && row.razorpay_payment_id ? row.razorpay_payment_id : void 0,
    source: row.source === "box_and_bite" ? "box_and_bite" : "storefront",
    vendorId: typeof row.vendor_id === "string" && row.vendor_id ? row.vendor_id : void 0,
    vendorName: String(row.vendor_name || ""),
    bookingId: typeof row.booking_id === "string" && row.booking_id ? row.booking_id : void 0,
    orderRef: typeof row.order_ref === "string" && row.order_ref ? row.order_ref : void 0,
    customerName: String(row.customer_name || ""),
    customerEmail: String(row.customer_email || ""),
    customerPhone: String(row.customer_phone || ""),
    amountInr: Number(row.amount_inr) || 0,
    status: String(row.status || "created").toLowerCase(),
    mode: row.mode === "live" ? "live" : "test",
    lastWebhookEvent: typeof row.last_webhook_event === "string" && row.last_webhook_event ? row.last_webhook_event : void 0,
    createdAt: String(row.created_at || (/* @__PURE__ */ new Date()).toISOString()),
    updatedAt: String(row.updated_at || (/* @__PURE__ */ new Date()).toISOString())
  };
}
async function getSubscriptionById(supabase, subscriptionId) {
  const { data, error } = await supabase.from("razorpay_subscriptions").select("*").eq("subscription_id", subscriptionId).maybeSingle();
  if (error) throw new Error(`Failed to read subscription record: ${error.message}`);
  return data ? rowToSubscriptionRecord(data) : null;
}
async function getSubscriptionsByVendor(supabase, vendorId) {
  const { data, error } = await supabase.from("razorpay_subscriptions").select("*").eq("vendor_id", vendorId).order("updated_at", { ascending: false }).limit(20);
  if (error) throw new Error(`Failed to read vendor subscriptions: ${error.message}`);
  return (data || []).map((r) => rowToSubscriptionRecord(r));
}
async function upsertSubscriptionRecord(supabase, record) {
  const { error } = await supabase.from("razorpay_subscriptions").upsert(
    {
      subscription_id: record.subscriptionId,
      plan_id: record.planId,
      short_url: record.shortUrl || null,
      vendor_id: record.vendorId,
      vendor_name: record.vendorName,
      owner_uid: record.ownerUid,
      customer_name: record.customerName,
      customer_email: record.customerEmail,
      customer_phone: record.customerPhone,
      billing_cycle: record.billingCycle,
      pricing_tier: record.pricingTier || "regular",
      amount_inr: record.amountInr,
      free_trial_days: record.freeTrialDays || 0,
      trial_ends_at: record.trialEndsAt || null,
      current_period_end: record.currentPeriodEnd || null,
      paid_count: record.paidCount || 0,
      status: record.status,
      mode: record.mode,
      razorpay_payment_id: record.razorpayPaymentId || null,
      next_charge_at: record.nextChargeAt || null,
      last_webhook_event: record.lastWebhookEvent || null,
      created_at: record.createdAt,
      updated_at: record.updatedAt
    },
    { onConflict: "subscription_id" }
  );
  if (error) {
    throw new Error(`Failed to persist Razorpay subscription: ${error.message}`);
  }
}
async function getPgOrderByIdOrRzpId(supabase, orderId, razorpayOrderId) {
  if (orderId) {
    const { data, error } = await supabase.from("razorpay_orders").select("*").eq("order_id", orderId).maybeSingle();
    if (error) throw new Error(`Failed to load payment order: ${error.message}`);
    if (data) return rowToPgOrderRecord(data);
  }
  if (razorpayOrderId) {
    const { data, error } = await supabase.from("razorpay_orders").select("*").eq("razorpay_order_id", razorpayOrderId).maybeSingle();
    if (error) throw new Error(`Failed to load payment order: ${error.message}`);
    if (data) return rowToPgOrderRecord(data);
  }
  return null;
}
async function upsertPgOrderRecord(supabase, record) {
  const { error } = await supabase.from("razorpay_orders").upsert(
    {
      order_id: record.orderId,
      razorpay_order_id: record.razorpayOrderId,
      razorpay_payment_id: record.razorpayPaymentId || null,
      source: record.source,
      vendor_id: record.vendorId || null,
      vendor_name: record.vendorName || "",
      booking_id: record.bookingId || null,
      order_ref: record.orderRef || null,
      customer_name: record.customerName,
      customer_email: record.customerEmail,
      customer_phone: record.customerPhone,
      amount_inr: record.amountInr,
      status: record.status,
      mode: record.mode,
      last_webhook_event: record.lastWebhookEvent || null,
      created_at: record.createdAt,
      updated_at: record.updatedAt
    },
    { onConflict: "order_id" }
  );
  if (error) {
    throw new Error(`Failed to persist Razorpay order: ${error.message}`);
  }
}
function getPlanAmountInr(planKey) {
  if (planKey === "annual") return BUSINESS_PLAN_PRICING_INR.annual;
  if (planKey === "founding_monthly") return BUSINESS_PLAN_PRICING_INR.foundingMonthly;
  return BUSINESS_PLAN_PRICING_INR.monthly;
}
async function countUsedFoundingVendorSpotsDb(supabase) {
  const { count, error } = await supabase.from("founding_vendor_slots").select("vendor_id", { count: "exact", head: true }).in("status", ["reserved", "active"]);
  if (error) {
    throw new Error(`Failed to count founding vendor slots: ${error.message}`);
  }
  return Number(count || 0);
}
async function claimFoundingVendorSlotAtomic(supabase, vendorId, subscriptionId) {
  const { data, error } = await supabase.rpc("claim_founding_vendor_slot", {
    p_vendor_id: vendorId,
    p_subscription_id: subscriptionId,
    p_limit: FOUNDING_VENDOR_LIMIT
  });
  if (error) {
    throw new Error(`Failed to claim Founding Vendor slot: ${error.message}`);
  }
  const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
  return {
    claimed: row?.claimed === true,
    usedCount: Number(row?.used_count) || 0,
    remainingCount: Number(row?.remaining_count) || 0
  };
}
async function setFoundingVendorSlotStatus(supabase, vendorId, status) {
  try {
    if (status === "released") {
      await supabase.from("founding_vendor_slots").delete().eq("vendor_id", vendorId);
    } else {
      await supabase.from("founding_vendor_slots").update({ status: "active", updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("vendor_id", vendorId);
    }
  } catch {
  }
}
async function ensureRazorpayPlanId(supabase, planKey, mode) {
  const envOverride = planKey === "annual" ? (process.env.RAZORPAY_PLAN_ANNUAL_ID || "").trim() : planKey === "founding_monthly" ? (process.env.RAZORPAY_PLAN_FOUNDING_MONTHLY_ID || "").trim() : (process.env.RAZORPAY_PLAN_MONTHLY_ID || "").trim();
  if (envOverride) return envOverride;
  const amountInr = getPlanAmountInr(planKey);
  const expectedAmountPaise = amountInr * 100;
  const cacheKey = `${mode}:${planKey}`;
  try {
    const { data } = await supabase.from("razorpay_plan_cache").select("plan_id, amount_inr").eq("cache_key", cacheKey).maybeSingle();
    const cachedId = typeof data?.plan_id === "string" ? data.plan_id.trim() : "";
    if (cachedId && Number(data?.amount_inr) === amountInr) {
      const existingPlan = await razorpayRequest(
        `/plans/${encodeURIComponent(cachedId)}`,
        { method: "GET" }
      );
      if (Number(existingPlan?.item?.amount) === expectedAmountPaise) {
        return cachedId;
      }
    }
  } catch {
  }
  const isAnnual = planKey === "annual";
  const isFounding = planKey === "founding_monthly";
  const created = await razorpayRequest("/plans", {
    method: "POST",
    body: {
      period: isAnnual ? "yearly" : "monthly",
      interval: 1,
      item: {
        name: isAnnual ? "FindMyBites Business Plan (Yearly)" : isFounding ? "FindMyBites Business Plan (Founding Vendor Monthly)" : "FindMyBites Business Plan (Monthly)",
        amount: expectedAmountPaise,
        currency: "INR",
        description: isAnnual ? "FindMyBites Business Plan \u2014 Annual recurring subscription (2 months free)" : isFounding ? "FindMyBites Business Plan \u2014 Founding Vendor limited monthly offer (first 50 vendors)" : "FindMyBites Business Plan \u2014 Monthly recurring auto-pay subscription"
      },
      notes: {
        platform: "FindMyBites",
        planKey,
        amountInr: String(amountInr)
      }
    }
  });
  const planId = String(created.id || "").trim();
  if (!planId) {
    throw new Error("Razorpay did not return a plan ID. Ensure Razorpay Subscriptions is enabled.");
  }
  await supabase.from("razorpay_plan_cache").upsert(
    {
      cache_key: cacheKey,
      plan_id: planId,
      amount_inr: amountInr,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    },
    { onConflict: "cache_key" }
  );
  return planId;
}
function hasActivePaidPeriodRemaining(record) {
  const nowMs = Date.now();
  const paidCount = Number(record.paidCount || 0);
  const trialEndsMs = record.trialEndsAt ? Date.parse(record.trialEndsAt) : Number.NaN;
  const inFreeTrial = Number.isFinite(trialEndsMs) && nowMs < trialEndsMs && paidCount <= 0;
  if (inFreeTrial) {
    return false;
  }
  const periodEndMs = record.currentPeriodEnd ? Date.parse(record.currentPeriodEnd) : Number.NaN;
  return paidCount > 0 && Number.isFinite(periodEndMs) && periodEndMs > nowMs;
}
async function syncVendorPlanFromSubscription(supabase, record) {
  const normalizedStatus = String(record.status || "").toLowerCase();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (ENTITLED_SUB_STATUSES.has(normalizedStatus)) {
    const { error } = await supabase.from("vendors").update({
      plan_tier: "business",
      monthly_auto_pay: record.billingCycle === "monthly",
      updated_at: nowIso
    }).eq("id", record.vendorId);
    if (error) {
      throw new Error(`Failed to activate vendor Business Plan: ${error.message}`);
    }
    if (record.pricingTier === "founding") {
      await setFoundingVendorSlotStatus(supabase, record.vendorId, "active");
    }
  } else if (TERMINATED_SUB_STATUSES.has(normalizedStatus)) {
    const keepUntilPaidPeriodEnds = hasActivePaidPeriodRemaining(record);
    const updatePayload = keepUntilPaidPeriodEnds ? {
      monthly_auto_pay: false,
      updated_at: nowIso
    } : {
      plan_tier: "free",
      monthly_auto_pay: false,
      custom_builder_enabled: false,
      updated_at: nowIso
    };
    const { error } = await supabase.from("vendors").update(updatePayload).eq("id", record.vendorId);
    if (error) {
      throw new Error(`Failed to sync terminated vendor plan: ${error.message}`);
    }
    if (record.pricingTier === "founding" && Number(record.paidCount || 0) <= 0) {
      await setFoundingVendorSlotStatus(supabase, record.vendorId, "released");
    }
  }
}
async function syncBookingPaidStatus(supabase, record) {
  if (!record.bookingId) return;
  try {
    let query = supabase.from("bookings").select("id, vendor_id, status, notes").eq("id", record.bookingId);
    if (record.vendorId) {
      query = query.eq("vendor_id", record.vendorId);
    }
    const { data: booking } = await query.maybeSingle();
    if (!booking) return;
    const prevNotes = typeof booking.notes === "string" ? booking.notes : "";
    const refTag = record.razorpayPaymentId || record.razorpayOrderId;
    const paidMarker = `Razorpay PAID (${refTag})`;
    const nextNotes = prevNotes.includes("Razorpay PAID") ? prevNotes : `${prevNotes ? `${prevNotes} | ` : ""}${paidMarker}`;
    let updateQuery = supabase.from("bookings").update({
      status: "Accepted",
      notes: nextNotes
    }).eq("id", record.bookingId);
    if (record.vendorId) {
      updateQuery = updateQuery.eq("vendor_id", record.vendorId);
    }
    await updateQuery;
  } catch (err) {
    console.warn("[Razorpay Booking Sync Note]:", err instanceof Error ? err.message : err);
  }
}
function registerRazorpayRoutes(router, deps) {
  const { getSupabase: getSupabase2, requireAuth: requireAuth2, isRootAdmin: isRootAdmin2, mediaBucket, adminEmail, handleApiError: handleApiError2 } = deps;
  async function isRazorpayLiveSettingEnabled(supabase) {
    try {
      const { data } = await supabase.from("site_settings").select("promo_enabled").eq("id", "payment_controls").maybeSingle();
      return Boolean(data?.promo_enabled);
    } catch {
      return false;
    }
  }
  router.get("/subscriptions/razorpay/config", async (_req, res) => {
    const creds = getRazorpayCredentials();
    let foundingSpotsRemaining = FOUNDING_VENDOR_LIMIT;
    let razorpayLive = false;
    try {
      const supabase = getSupabase2();
      const [usedFounding, liveFlag] = await Promise.all([
        countUsedFoundingVendorSpotsDb(supabase),
        isRazorpayLiveSettingEnabled(supabase)
      ]);
      foundingSpotsRemaining = Math.max(0, FOUNDING_VENDOR_LIMIT - usedFounding);
      razorpayLive = liveFlag;
    } catch {
      foundingSpotsRemaining = FOUNDING_VENDOR_LIMIT;
      razorpayLive = false;
    }
    const activeConfigured = razorpayLive && creds.configured;
    res.json({
      configured: activeConfigured,
      razorpayLive,
      mode: creds.mode,
      keyId: activeConfigured ? creds.keyId : null,
      currency: "INR",
      plans: {
        monthlyInr: BUSINESS_PLAN_PRICING_INR.monthly,
        foundingMonthlyInr: BUSINESS_PLAN_PRICING_INR.foundingMonthly,
        foundingVendorLimit: FOUNDING_VENDOR_LIMIT,
        foundingSpotsRemaining,
        annualInr: BUSINESS_PLAN_PRICING_INR.annual,
        freeTrialDays: FREE_TRIAL_DAYS
      }
    });
  });
  router.get("/subscriptions/razorpay/vendor/:vendorId", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const vendorId = sanitizeId2(req.params.vendorId);
      if (!vendorId) {
        return res.status(400).json({ error: "Invalid vendor ID." });
      }
      const { data: vendor, error: vErr } = await supabase.from("vendors").select("id, owner_id, name, plan_tier, monthly_auto_pay").eq("id", vendorId).maybeSingle();
      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (!admin && vendor.owner_id !== user.uid) {
        return res.status(403).json({ error: "Not authorized to view billing for this storefront." });
      }
      const records = await getSubscriptionsByVendor(supabase, vendorId);
      const latest = records[0] || null;
      let effectivePlanTier = String(vendor.plan_tier || "free");
      let effectiveAutoPay = Boolean(vendor.monthly_auto_pay);
      if (latest && TERMINATED_SUB_STATUSES.has(String(latest.status || "").toLowerCase()) && (effectivePlanTier === "business" || effectivePlanTier === "pro") && !hasActivePaidPeriodRemaining(latest)) {
        await syncVendorPlanFromSubscription(supabase, latest);
        effectivePlanTier = "free";
        effectiveAutoPay = false;
      }
      const creds = getRazorpayCredentials();
      res.json({
        configured: creds.configured,
        mode: creds.mode,
        keyId: creds.configured ? creds.keyId : null,
        vendorPlanTier: effectivePlanTier,
        monthlyAutoPay: effectiveAutoPay,
        subscription: latest
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to fetch Razorpay subscription details.");
    }
  });
  router.post("/subscriptions/razorpay/create", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const creds = getRazorpayCredentials();
      const razorpayLive = await isRazorpayLiveSettingEnabled(supabase);
      if (!razorpayLive) {
        return res.status(503).json({
          error: "Online plan payments open soon. Join the Founding Vendor waitlist on WhatsApp!",
          razorpayLive: false
        });
      }
      if (!creds.configured) {
        return res.status(503).json({
          error: "Razorpay is not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets.",
          needsSetup: true
        });
      }
      const body = req.body || {};
      const vendorId = sanitizeId2(body.vendorId);
      const billingCycle = body.billingCycle === "annual" ? "annual" : "monthly";
      if (!vendorId) {
        return res.status(400).json({ error: "Valid vendorId is required." });
      }
      const { data: vendor, error: vErr } = await supabase.from("vendors").select("id, owner_id, name, whatsapp_number").eq("id", vendorId).maybeSingle();
      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (!admin && vendor.owner_id !== user.uid) {
        return res.status(403).json({ error: "You do not have permission to manage billing for this storefront." });
      }
      const customerName = String(body.customerName || user.name || vendor.name || "FindMyBites Vendor").trim().slice(0, 80);
      const customerEmail = sanitizeEmail(body.customerEmail || user.email);
      const customerPhone = sanitizePhone(body.customerPhone || vendor.whatsapp_number);
      if (!customerEmail) {
        return res.status(400).json({ error: "Please provide a valid email address for billing receipts." });
      }
      if (!customerPhone) {
        return res.status(400).json({ error: "Please provide a valid 10-digit Indian mobile number for UPI AutoPay / Cards." });
      }
      const vendorSubs = await getSubscriptionsByVendor(supabase, vendorId);
      const requestedFounding = Boolean(body.foundingOffer) && billingCycle === "monthly";
      let reservedFoundingSlot = false;
      if (requestedFounding) {
        const slotClaim = await claimFoundingVendorSlotAtomic(
          supabase,
          vendorId,
          `pending-${Date.now()}`
        );
        if (!slotClaim.claimed) {
          return res.status(400).json({
            error: "All 50 Founding Vendor spots have been claimed. Please select the regular \u20B9299/month or \u20B92,990/year plan."
          });
        }
        reservedFoundingSlot = true;
      }
      const requestedFreeTrial = Boolean(body.freeTrial);
      const alreadyHadPriorSub = vendorSubs.some(
        (r) => ENTITLED_SUB_STATUSES.has(String(r.status || "").toLowerCase()) || TERMINATED_SUB_STATUSES.has(String(r.status || "").toLowerCase())
      );
      const applyFreeTrial = requestedFreeTrial && (admin || !alreadyHadPriorSub);
      const startAtUnix = applyFreeTrial ? Math.floor(Date.now() / 1e3) + FREE_TRIAL_DAYS * 24 * 60 * 60 : void 0;
      const planKey = billingCycle === "annual" ? "annual" : requestedFounding ? "founding_monthly" : "monthly";
      const pricingTier = requestedFounding ? "founding" : "regular";
      const amountInr = getPlanAmountInr(planKey);
      let rzpSub;
      let planId;
      try {
        planId = await ensureRazorpayPlanId(supabase, planKey, creds.mode);
        rzpSub = await razorpayRequest("/subscriptions", {
          method: "POST",
          body: {
            plan_id: planId,
            total_count: billingCycle === "annual" ? 10 : 60,
            quantity: 1,
            customer_notify: 1,
            ...startAtUnix ? { start_at: startAtUnix } : {},
            notes: {
              vendorId,
              vendorName: String(vendor.name || "Storefront").slice(0, 80),
              ownerUid: user.uid,
              billingCycle,
              pricingTier,
              freeTrialDays: String(applyFreeTrial ? FREE_TRIAL_DAYS : 0),
              customerEmail,
              customerPhone
            }
          }
        });
      } catch (rzpErr) {
        if (reservedFoundingSlot) {
          await setFoundingVendorSlotStatus(supabase, vendorId, "released");
        }
        throw rzpErr;
      }
      const subscriptionId = String(rzpSub.id || "").trim();
      if (!subscriptionId) {
        if (reservedFoundingSlot) {
          await setFoundingVendorSlotStatus(supabase, vendorId, "released");
        }
        throw new Error(
          "Razorpay did not return a subscription ID. Ensure Razorpay Subscriptions is enabled on your account."
        );
      }
      if (reservedFoundingSlot) {
        await claimFoundingVendorSlotAtomic(supabase, vendorId, subscriptionId);
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const trialEndsAt = applyFreeTrial && startAtUnix ? new Date(startAtUnix * 1e3).toISOString() : void 0;
      const currentPeriodEnd = typeof rzpSub.current_end === "number" && rzpSub.current_end > 0 ? new Date(rzpSub.current_end * 1e3).toISOString() : void 0;
      const record = {
        subscriptionId,
        planId,
        shortUrl: rzpSub.short_url ? String(rzpSub.short_url) : void 0,
        vendorId,
        vendorName: String(vendor.name || "Storefront"),
        ownerUid: user.uid,
        customerName,
        customerEmail,
        customerPhone,
        billingCycle,
        pricingTier,
        amountInr,
        freeTrialDays: applyFreeTrial ? FREE_TRIAL_DAYS : 0,
        trialEndsAt,
        currentPeriodEnd,
        paidCount: Number(rzpSub.paid_count || 0),
        status: String(rzpSub.status || "created").toLowerCase(),
        mode: creds.mode,
        nextChargeAt: rzpSub.charge_at ? new Date(rzpSub.charge_at * 1e3).toISOString() : trialEndsAt,
        createdAt: now,
        updatedAt: now
      };
      await upsertSubscriptionRecord(supabase, record);
      res.status(201).json({
        subscriptionId: record.subscriptionId,
        planId: record.planId,
        shortUrl: record.shortUrl,
        keyId: creds.keyId,
        status: record.status,
        mode: creds.mode,
        amountInr: record.amountInr,
        billingCycle: record.billingCycle,
        pricingTier: record.pricingTier,
        freeTrialDays: record.freeTrialDays,
        trialEndsAt: record.trialEndsAt
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to create Razorpay subscription.");
    }
  });
  router.post("/subscriptions/razorpay/verify", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const creds = getRazorpayCredentials();
      const body = req.body || {};
      const subscriptionId = sanitizeId2(body.subscriptionId || body.razorpay_subscription_id);
      const razorpayPaymentId = sanitizeId2(body.razorpayPaymentId || body.razorpay_payment_id);
      const razorpaySignature = String(
        body.razorpaySignature || body.razorpay_signature || ""
      ).trim();
      if (!subscriptionId) {
        return res.status(400).json({ error: "subscriptionId is required." });
      }
      const existing = await getSubscriptionById(supabase, subscriptionId);
      if (!existing) {
        return res.status(404).json({ error: "Subscription record not found." });
      }
      const { data: vendor, error: vErr } = await supabase.from("vendors").select("id, owner_id, name").eq("id", existing.vendorId).maybeSingle();
      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: "Associated storefront not found." });
      }
      if (!admin && vendor.owner_id !== user.uid && existing.ownerUid !== user.uid) {
        return res.status(403).json({ error: "Not authorized to verify this subscription." });
      }
      let signatureVerified = false;
      if (razorpayPaymentId && razorpaySignature) {
        if (!verifyRazorpayHmac(
          `${razorpayPaymentId}|${subscriptionId}`,
          razorpaySignature,
          creds.keySecret
        )) {
          return res.status(400).json({ error: "Razorpay subscription signature verification failed." });
        }
        signatureVerified = true;
      }
      const rzpSub = await razorpayRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId)}`,
        { method: "GET" }
      );
      let liveStatus = String(rzpSub.status || existing.status || "created").toLowerCase();
      if (signatureVerified && liveStatus === "created") {
        liveStatus = "authenticated";
      }
      const updatedRecord = {
        ...existing,
        status: liveStatus,
        shortUrl: rzpSub.short_url ? String(rzpSub.short_url) : existing.shortUrl,
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        paidCount: typeof rzpSub.paid_count === "number" ? rzpSub.paid_count : existing.paidCount || 0,
        currentPeriodEnd: typeof rzpSub.current_end === "number" && rzpSub.current_end > 0 ? new Date(rzpSub.current_end * 1e3).toISOString() : existing.currentPeriodEnd,
        nextChargeAt: rzpSub.charge_at ? new Date(rzpSub.charge_at * 1e3).toISOString() : existing.nextChargeAt,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await upsertSubscriptionRecord(supabase, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);
      const activated = ENTITLED_SUB_STATUSES.has(liveStatus) || signatureVerified;
      res.json({
        subscription: updatedRecord,
        status: liveStatus,
        activated,
        vendorId: updatedRecord.vendorId,
        message: activated ? `Business Plan activated via Razorpay (${updatedRecord.billingCycle === "monthly" ? "Monthly Auto-Pay" : "Annual"})!` : `Current Razorpay subscription status: ${liveStatus.toUpperCase()}. Complete payment to activate Business Plan.`
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to verify Razorpay subscription.");
    }
  });
  router.post("/subscriptions/razorpay/cancel", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const body = req.body || {};
      const subscriptionId = sanitizeId2(body.subscriptionId);
      if (!subscriptionId) {
        return res.status(400).json({ error: "subscriptionId is required." });
      }
      const existing = await getSubscriptionById(supabase, subscriptionId);
      if (!existing) {
        return res.status(404).json({ error: "Subscription record not found." });
      }
      const { data: vendor, error: vErr } = await supabase.from("vendors").select("id, owner_id").eq("id", existing.vendorId).maybeSingle();
      if (vErr) throw new Error(vErr.message);
      if (!vendor) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (!admin && vendor.owner_id !== user.uid && existing.ownerUid !== user.uid) {
        return res.status(403).json({ error: "Not authorized to cancel this subscription." });
      }
      const rzpSub = await razorpayRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
        {
          method: "POST",
          body: { cancel_at_cycle_end: 0 }
        }
      );
      const nextStatus = String(rzpSub.status || "cancelled").toLowerCase();
      const updatedRecord = {
        ...existing,
        status: nextStatus,
        paidCount: typeof rzpSub.paid_count === "number" ? rzpSub.paid_count : existing.paidCount || 0,
        currentPeriodEnd: typeof rzpSub.current_end === "number" && rzpSub.current_end > 0 ? new Date(rzpSub.current_end * 1e3).toISOString() : existing.currentPeriodEnd,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await upsertSubscriptionRecord(supabase, updatedRecord);
      await syncVendorPlanFromSubscription(supabase, updatedRecord);
      const keptUntilEnd = hasActivePaidPeriodRemaining(updatedRecord);
      res.json({
        subscription: updatedRecord,
        status: nextStatus,
        message: keptUntilEnd ? "Razorpay recurring auto-pay has been cancelled. Your Business Plan stays active until the end of your already-paid billing period." : "Razorpay subscription cancelled and storefront reverted to the Free Plan."
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to cancel Razorpay subscription.");
    }
  });
  router.get("/payments/razorpay/store-eligibility/:vendorId", async (_req, res) => {
    const creds = getRazorpayCredentials();
    return res.json({
      razorpayAvailable: false,
      configured: false,
      razorpayLive: false,
      mode: creds.mode,
      keyId: null
    });
  });
  router.post("/payments/razorpay/create-order", async (_req, res) => {
    return res.status(403).json({
      error: "Razorpay is enabled for vendor Business Plan subscriptions only, not product orders.",
      razorpayLive: false
    });
  });
  router.post("/payments/razorpay/verify-order", async (req, res) => {
    try {
      const supabase = getSupabase2();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("rzp-verify-order-ip", clientIp),
        15 * 60,
        20
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many payment verification attempts. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds
        });
      }
      const creds = getRazorpayCredentials();
      const body = req.body || {};
      const orderId = sanitizeId2(body.orderId);
      const razorpayOrderId = sanitizeId2(body.razorpayOrderId || body.razorpay_order_id);
      const razorpayPaymentId = sanitizeId2(body.razorpayPaymentId || body.razorpay_payment_id);
      const razorpaySignature = String(
        body.razorpaySignature || body.razorpay_signature || ""
      ).trim();
      const suppliedOrderRef = String(
        body.orderRef || body.orderToken || body.reference || ""
      ).trim();
      if (!orderId && !razorpayOrderId) {
        return res.status(400).json({ error: "orderId or razorpayOrderId is required." });
      }
      const existing = await getPgOrderByIdOrRzpId(supabase, orderId, razorpayOrderId);
      if (!existing) {
        return res.status(404).json({ error: "Payment order record not found." });
      }
      let isAuthorizedCaller = false;
      try {
        const rawAuth = req.headers.authorization;
        const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
        if (authHeader && authHeader.startsWith("Bearer ") && deps.verifyFirebaseIdToken) {
          const decoded = await deps.verifyFirebaseIdToken(authHeader.slice("Bearer ".length).trim());
          if (isRootAdmin2(decoded)) {
            isAuthorizedCaller = true;
          } else {
            const callerEmail = String(decoded.email || "").trim().toLowerCase();
            const orderEmail = String(existing.customerEmail || "").trim().toLowerCase();
            if (callerEmail && orderEmail && callerEmail === orderEmail) {
              isAuthorizedCaller = true;
            } else if (existing.bookingId) {
              const { data: bkRow } = await supabase.from("bookings").select("customer_id, vendor_owner_id").eq("id", existing.bookingId).maybeSingle();
              if (bkRow && (String(bkRow.customer_id || "") === decoded.uid || String(bkRow.vendor_owner_id || "") === decoded.uid)) {
                isAuthorizedCaller = true;
              }
            }
          }
        }
      } catch {
      }
      if (!isAuthorizedCaller && suppliedOrderRef && existing.orderRef) {
        const expectedBuf = crypto4.createHash("sha256").update(existing.orderRef.trim()).digest();
        const suppliedBuf = crypto4.createHash("sha256").update(suppliedOrderRef).digest();
        if (crypto4.timingSafeEqual(expectedBuf, suppliedBuf)) {
          isAuthorizedCaller = true;
        }
      }
      if (!isAuthorizedCaller) {
        return res.status(403).json({
          error: "Sign in as the order owner or provide the matching order reference to verify this order."
        });
      }
      let signatureValid = false;
      if (razorpayPaymentId || razorpaySignature) {
        if (!razorpayPaymentId || !razorpaySignature) {
          return res.status(400).json({
            error: "Both razorpay_payment_id and razorpay_signature are required for verification."
          });
        }
        if (!verifyRazorpayHmac(
          `${existing.razorpayOrderId}|${razorpayPaymentId}`,
          razorpaySignature,
          creds.keySecret
        )) {
          return res.status(400).json({ error: "Razorpay payment signature verification failed." });
        }
        signatureValid = true;
      }
      const rzpOrder = await razorpayRequest(
        `/orders/${encodeURIComponent(existing.razorpayOrderId)}`,
        { method: "GET" }
      );
      let paymentCaptured = false;
      if (razorpayPaymentId) {
        try {
          const rzpPay = await razorpayRequest(
            `/payments/${encodeURIComponent(razorpayPaymentId)}`,
            { method: "GET" }
          );
          const pStatus = String(rzpPay.status || "").toLowerCase();
          const orderMatches = !rzpPay.order_id || rzpPay.order_id === existing.razorpayOrderId;
          paymentCaptured = orderMatches && (pStatus === "captured" || pStatus === "authorized") && Number(rzpPay.amount || 0) + 50 >= Math.round(existing.amountInr * 100);
        } catch {
          paymentCaptured = false;
        }
      }
      const liveStatus = String(rzpOrder.status || existing.status || "created").toLowerCase();
      const amountPaidPaise = Number(rzpOrder.amount_paid || 0);
      const paidByOrder = liveStatus === "paid" && amountPaidPaise + 50 >= Math.round(existing.amountInr * 100);
      const paid = paidByOrder || signatureValid && paymentCaptured;
      const updated = {
        ...existing,
        razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
        status: paid ? "paid" : liveStatus,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await upsertPgOrderRecord(supabase, updated);
      if (paid) {
        await syncBookingPaidStatus(supabase, updated);
      }
      res.json({
        paid,
        status: updated.status,
        orderId: updated.orderId,
        razorpayOrderId: updated.razorpayOrderId,
        razorpayPaymentId: updated.razorpayPaymentId,
        amountInr: updated.amountInr,
        source: updated.source,
        vendorName: updated.vendorName,
        orderRef: updated.orderRef,
        message: paid ? `Payment of \u20B9${updated.amountInr.toLocaleString("en-IN")} verified via Razorpay (${updated.razorpayPaymentId || updated.razorpayOrderId})!` : `Current Razorpay payment status: ${liveStatus.toUpperCase()}. Complete payment to confirm your order.`
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to verify Razorpay payment.");
    }
  });
  const handleRazorpayWebhook = async (req, res) => {
    try {
      const creds = getRazorpayCredentials();
      if (!creds.webhookSecret) {
        return res.status(503).json({
          error: "RAZORPAY_WEBHOOK_SECRET is not configured on the server. Set RAZORPAY_WEBHOOK_SECRET in your environment variables (never reuse RAZORPAY_KEY_SECRET)."
        });
      }
      const sigHeader = req.headers["x-razorpay-signature"];
      const signature = typeof sigHeader === "string" ? sigHeader : "";
      const rawBody = typeof req.rawBody === "string" && req.rawBody.length > 0 ? req.rawBody : typeof req.body === "string" ? req.body : "";
      if (!rawBody) {
        return res.status(400).json({ error: "Raw webhook request body is missing." });
      }
      if (!verifyRazorpayHmac(rawBody, signature, creds.webhookSecret)) {
        return res.status(401).json({ error: "Invalid Razorpay webhook signature." });
      }
      const payload = typeof req.body === "object" && req.body !== null ? req.body : JSON.parse(rawBody);
      const event = String(payload.event || "").trim();
      const entityPayload = payload.payload || {};
      const supabase = getSupabase2();
      if (event.startsWith("subscription.")) {
        const subWrap = entityPayload.subscription || {};
        const subEntity = subWrap.entity || {};
        const payWrap = entityPayload.payment || {};
        const payEntity = payWrap.entity || {};
        const subscriptionId = sanitizeId2(subEntity.id);
        if (!subscriptionId) {
          return res.status(200).json({ ok: true, ignored: true });
        }
        const existing = await getSubscriptionById(supabase, subscriptionId);
        if (!existing) {
          return res.status(200).json({ ok: true, ignored: true });
        }
        const nextStatus = String(
          subEntity.status || (event === "subscription.cancelled" ? "cancelled" : event === "subscription.expired" ? "expired" : event === "subscription.halted" ? "halted" : event === "subscription.completed" ? "completed" : event === "subscription.activated" || event === "subscription.charged" ? "active" : event === "subscription.authenticated" ? "authenticated" : existing.status)
        ).toLowerCase();
        const paidCountFromSub = typeof subEntity.paid_count === "number" ? subEntity.paid_count : event === "subscription.charged" ? (existing.paidCount || 0) + 1 : existing.paidCount || 0;
        const currentPeriodEnd = typeof subEntity.current_end === "number" && subEntity.current_end > 0 ? new Date(subEntity.current_end * 1e3).toISOString() : existing.currentPeriodEnd;
        const updatedRecord = {
          ...existing,
          status: nextStatus,
          razorpayPaymentId: payEntity.id ? String(payEntity.id) : existing.razorpayPaymentId,
          paidCount: paidCountFromSub,
          currentPeriodEnd,
          nextChargeAt: typeof subEntity.charge_at === "number" ? new Date(subEntity.charge_at * 1e3).toISOString() : existing.nextChargeAt,
          lastWebhookEvent: event,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        await upsertSubscriptionRecord(supabase, updatedRecord);
        await syncVendorPlanFromSubscription(supabase, updatedRecord);
        return res.status(200).json({ ok: true, handled: "subscription", status: nextStatus });
      }
      if (event === "payment.captured" || event === "order.paid") {
        const payWrap = entityPayload.payment || {};
        const payEntity = payWrap.entity || {};
        const orderWrap = entityPayload.order || {};
        const orderEntity = orderWrap.entity || {};
        const razorpayOrderId = sanitizeId2(orderEntity.id || payEntity.order_id);
        const razorpayPaymentId = sanitizeId2(payEntity.id);
        const notes = orderEntity.notes || payEntity.notes || {};
        const noteOrderId = sanitizeId2(notes.orderId);
        const amountPaise = Number(payEntity.amount || orderEntity.amount_paid || orderEntity.amount || 0);
        const paidInr = Math.round(amountPaise / 100);
        if (noteOrderId.startsWith("mbo-")) {
          await verifyMysteryBoxOrderFromRazorpayWebhook(
            supabase,
            mediaBucket,
            noteOrderId,
            razorpayPaymentId || razorpayOrderId,
            paidInr
          );
          return res.status(200).json({ ok: true, handled: "mystery_box", status: "paid" });
        }
        if (razorpayOrderId || noteOrderId) {
          const existing = await getPgOrderByIdOrRzpId(supabase, noteOrderId, razorpayOrderId);
          if (existing) {
            const updated = {
              ...existing,
              razorpayPaymentId: razorpayPaymentId || existing.razorpayPaymentId,
              status: "paid",
              lastWebhookEvent: event,
              updatedAt: (/* @__PURE__ */ new Date()).toISOString()
            };
            await upsertPgOrderRecord(supabase, updated);
            await syncBookingPaidStatus(supabase, updated);
            return res.status(200).json({ ok: true, handled: "order", status: "paid" });
          }
        }
      }
      return res.status(200).json({ ok: true, ignored: true });
    } catch (err) {
      handleApiError2(res, err, "Failed to process Razorpay webhook.");
    }
  };
  router.post("/payments/razorpay/webhook", handleRazorpayWebhook);
  router.post("/subscriptions/razorpay/webhook", handleRazorpayWebhook);
}

// api/_lib/leadsApi.ts
import crypto5 from "crypto";
var LEAD_NOTE_PREFIX = "[FMB_LEAD_V1]";
var LEAD_POLICY_VERSION = "2026-12-05";
var DEFAULT_LEAD_REMINDER_TEMPLATE = "Hi {vendor}, you have a new enquiry on FindMyBites for {item}, needed on {date}. Please open your dashboard and reply today: {dashboard link}. If you are not available, reply NO and we will offer it to another baker.";
var DEFAULT_LEAD_DASHBOARD_URL = "https://www.findmybites.com/?dashboard=leads";
var DEFAULT_LEAD_RETENTION_DAYS = 180;
var SPAM_PATTERNS = [
  /<\s*script/i,
  /javascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
  /https?:\/\//i,
  /\bwww\./i,
  /\b(bit\.ly|tinyurl\.com|t\.me\/|wa\.me\/)\b/i,
  /\b(porn|xxx|escort|betting\s+app|casino|crypto\s+profit|forex\s+signal|instant\s+loan|seo\s+service|whatsapp\s+group|telegram\s+channel|click\s+here|win\s+cash)\b/i
];
function stripHtmlAndControl(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}
function containsSpam(text) {
  if (!text) return false;
  for (const re of SPAM_PATTERNS) {
    if (re.test(text)) return true;
  }
  if (/(.)\1{8,}/.test(text)) return true;
  return false;
}
function normalizeIndianMobileServer(raw) {
  const cleaned = typeof raw === "string" ? raw.trim() : "";
  let digits = cleaned.replace(/\D/g, "");
  if (!digits) {
    return { ok: false, error: "Please enter a valid 10-digit Indian mobile number." };
  }
  if (digits.startsWith("00") && digits.length > 10) digits = digits.slice(2);
  if (digits.startsWith("910") && digits.length === 13) digits = digits.slice(3);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      ok: false,
      error: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9."
    };
  }
  if (/^(\d)\1{9}$/.test(digits) || digits === "9876543210" || digits === "9820001122") {
    return { ok: false, error: "Please enter your real mobile number." };
  }
  return {
    ok: true,
    normalized: `+91${digits}`,
    digits10: digits,
    last4: digits.slice(-4)
  };
}
var warnedMissingLeadHashSecret = false;
function hashPhoneLegacy(normalizedPhone) {
  return crypto5.createHash("sha256").update(`fmb-lead-phone:${normalizedPhone}`).digest("hex").slice(0, 32);
}
function hashPhone(normalizedPhone) {
  const secret = (process.env.LEAD_HASH_SECRET || "").trim();
  if (secret) {
    return crypto5.createHmac("sha256", secret).update(`fmb-lead-phone:${normalizedPhone}`).digest("hex").slice(0, 32);
  }
  if (!warnedMissingLeadHashSecret) {
    warnedMissingLeadHashSecret = true;
    console.warn(
      "[Leads] LEAD_HASH_SECRET is not configured; falling back to legacy SHA-256 phone hashing."
    );
  }
  return hashPhoneLegacy(normalizedPhone);
}
function getAllPhoneHashVariants(normalizedPhone) {
  const primary = hashPhone(normalizedPhone);
  const legacy = hashPhoneLegacy(normalizedPhone);
  return primary === legacy ? [primary] : [primary, legacy];
}
function bookingStatusForLead(status) {
  if (status === "new" || status === "seen") return "Awaiting Vendor Reply";
  if (status === "accepted" || status === "replied") return "Confirmed Enquiry";
  if (status === "ordered") return "Completed";
  return "Cancelled";
}
function isPlatformLeadRow(row) {
  const id = typeof row.id === "string" ? row.id : "";
  const notes = typeof row.notes === "string" ? row.notes : "";
  return id.startsWith("lead-") || notes.startsWith(LEAD_NOTE_PREFIX);
}
function parseLeadEnvelope(row) {
  const notes = typeof row.notes === "string" ? row.notes : "";
  if (!notes.startsWith(LEAD_NOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(notes.slice(LEAD_NOTE_PREFIX.length));
    if (!parsed || parsed.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}
function encodeLeadEnvelope(env) {
  return `${LEAD_NOTE_PREFIX}${JSON.stringify(env)}`;
}
function extractVendorLeadTerms(customLinksRaw) {
  if (!Array.isArray(customLinksRaw)) {
    return { leadTermsAcceptedAt: null, leadTermsVersion: null };
  }
  for (const item of customLinksRaw) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    if (obj.id !== "__fmb_legal_consent__") continue;
    const consent = obj.consent;
    if (consent && typeof consent === "object") {
      const c = consent;
      const acceptedAt = typeof c.leadTermsAcceptedAt === "string" && c.leadTermsAcceptedAt.trim() ? c.leadTermsAcceptedAt.trim() : null;
      const version = typeof c.leadTermsVersion === "string" && c.leadTermsVersion.trim() ? c.leadTermsVersion.trim() : null;
      return { leadTermsAcceptedAt: acceptedAt, leadTermsVersion: version };
    }
  }
  return { leadTermsAcceptedAt: null, leadTermsVersion: null };
}
function computeResponseMinutes(createdAtIso, acceptedAtIso) {
  if (!acceptedAtIso) return null;
  const start = Date.parse(createdAtIso);
  const end = Date.parse(acceptedAtIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 6e4 * 10) / 10;
}
function parseLeadSettingsRow(row) {
  const rawMode = typeof row?.site_title === "string" ? row.site_title.trim() : "";
  const leadUnlockMode = rawMode === "business_only" || rawMode === "paid" ? rawMode : "free_for_all";
  const leadReminderTemplate = typeof row?.site_description === "string" && row.site_description.trim() ? row.site_description.trim() : DEFAULT_LEAD_REMINDER_TEMPLATE;
  const leadDashboardUrl = typeof row?.promo_text === "string" && row.promo_text.trim() ? row.promo_text.trim() : DEFAULT_LEAD_DASHBOARD_URL;
  let leadRetentionDays = DEFAULT_LEAD_RETENTION_DAYS;
  if (typeof row?.site_keywords === "string" && row.site_keywords.trim()) {
    try {
      const parsed = JSON.parse(row.site_keywords);
      const n = Math.round(Number(parsed.leadRetentionDays));
      if (Number.isFinite(n) && n >= 7 && n <= 3650) {
        leadRetentionDays = n;
      }
    } catch {
    }
  }
  const leadModeMasterEnabled = row ? Boolean(row.promo_enabled) : true;
  return {
    leadModeMasterEnabled,
    leadUnlockMode,
    leadReminderTemplate,
    leadDashboardUrl,
    leadRetentionDays
  };
}
async function fetchLeadSettings(supabase) {
  const { data } = await supabase.from("site_settings").select("*").eq("id", "lead_controls").maybeSingle();
  return parseLeadSettingsRow(data);
}
async function readLeadFunnelState(supabase) {
  const { data } = await supabase.from("site_settings").select("site_keywords").eq("id", "lead_funnel_stats").maybeSingle();
  const fallback = {
    formOpened: 0,
    lastPurgeAtIso: null,
    lastPurgeCount: null,
    lastPurgeBy: null
  };
  if (!data || typeof data.site_keywords !== "string") return fallback;
  try {
    const parsed = JSON.parse(data.site_keywords);
    const n = Math.round(Number(parsed.formOpened));
    const lastPurgeCountRaw = typeof parsed.lastPurgeCount === "number" && Number.isFinite(parsed.lastPurgeCount) ? Math.max(0, Math.round(parsed.lastPurgeCount)) : null;
    return {
      formOpened: Number.isFinite(n) && n >= 0 ? n : 0,
      lastPurgeAtIso: typeof parsed.lastPurgeAtIso === "string" && parsed.lastPurgeAtIso.trim() ? parsed.lastPurgeAtIso.trim() : null,
      lastPurgeCount: lastPurgeCountRaw,
      lastPurgeBy: typeof parsed.lastPurgeBy === "string" && parsed.lastPurgeBy.trim() ? parsed.lastPurgeBy.trim() : null
    };
  } catch {
    return fallback;
  }
}
async function writeLeadFunnelState(supabase, nextState, updatedBy = "system") {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  await supabase.from("site_settings").upsert(
    {
      id: "lead_funnel_stats",
      require_vendor_approval: false,
      snowfall_enabled: false,
      promo_enabled: false,
      promo_text: "",
      promo_cta_label: "",
      site_title: "lead_funnel_stats",
      site_description: "Real platform lead funnel counters and retention purge log",
      site_keywords: JSON.stringify(nextState),
      updated_by: updatedBy,
      updated_at: nowIso
    },
    { onConflict: "id" }
  );
}
async function incrementFormOpenedCount(supabase) {
  const current = await readLeadFunnelState(supabase);
  await writeLeadFunnelState(
    supabase,
    {
      ...current,
      formOpened: current.formOpened + 1
    },
    "system"
  );
}
function verifyCronSecretHeader(headers) {
  const configured = (process.env.CRON_SECRET || "").trim();
  if (!configured || configured.length < 16) {
    return {
      ok: false,
      status: 503,
      error: "Automatic retention purge is not configured on the server (missing CRON_SECRET)."
    };
  }
  const rawAuth = headers["authorization"] ?? headers["Authorization"];
  const authStr = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || "";
  const bearerMatch = authStr.match(/^Bearer\s+(.+)$/i);
  const rawHeaderSecret = headers["x-cron-secret"] ?? headers["X-Cron-Secret"];
  const headerStr = Array.isArray(rawHeaderSecret) ? rawHeaderSecret[0] : rawHeaderSecret || "";
  const provided = (bearerMatch ? bearerMatch[1] : headerStr).trim();
  if (!provided) {
    return { ok: false, status: 401, error: "Missing cron authorization secret." };
  }
  const expectedDigest = crypto5.createHash("sha256").update(configured).digest();
  const providedDigest = crypto5.createHash("sha256").update(provided).digest();
  if (!crypto5.timingSafeEqual(expectedDigest, providedDigest)) {
    return { ok: false, status: 403, error: "Invalid cron authorization secret." };
  }
  return { ok: true };
}
var LEAD_BATCH_SIZE = 200;
var LEAD_MAX_PURGE_BATCHES = 50;
function escapeLikePattern(value) {
  return value.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}
async function countExpiredPendingPurgeLeads(supabase, retentionDays) {
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1e3).toISOString();
  let pending = 0;
  let offset = 0;
  const pageSize = 500;
  for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
    const { data: oldRows, error } = await supabase.from("bookings").select("id, notes").like("id", "lead-%").lt("created_at", cutoffIso).neq("customer_email", "deleted").order("created_at", { ascending: true }).range(offset, offset + pageSize - 1);
    if (error || !Array.isArray(oldRows) || oldRows.length === 0) break;
    for (const r of oldRows) {
      const env = parseLeadEnvelope(r);
      if (env && !env.piiDeletedAtIso) {
        pending += 1;
      }
    }
    if (oldRows.length < pageSize) break;
    offset += pageSize;
  }
  return pending;
}
async function runLeadRetentionPurge(supabase, actor, recordAudit) {
  const leadSettings = await fetchLeadSettings(supabase);
  const retentionDays = leadSettings.leadRetentionDays;
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1e3).toISOString();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  let purgedCount = 0;
  for (let batch = 0; batch < LEAD_MAX_PURGE_BATCHES; batch += 1) {
    const { data: oldRows, error } = await supabase.from("bookings").select("*").like("id", "lead-%").lt("created_at", cutoffIso).neq("customer_email", "deleted").order("created_at", { ascending: true }).limit(LEAD_BATCH_SIZE);
    if (error) throw new Error(error.message);
    if (!oldRows || oldRows.length === 0) break;
    let progressed = 0;
    for (const r of oldRows) {
      const env = parseLeadEnvelope(r);
      if (!env) {
        const { error: markErr } = await supabase.from("bookings").update({ customer_email: "deleted", updated_at: nowIso }).eq("id", String(r.id));
        if (!markErr) progressed += 1;
        continue;
      }
      if (env.piiDeletedAtIso) {
        const { error: markErr } = await supabase.from("bookings").update({ customer_email: "deleted", updated_at: nowIso }).eq("id", String(r.id));
        if (!markErr) progressed += 1;
        continue;
      }
      env.customerName = "[Deleted - Retention]";
      env.customerPhone = "";
      env.phoneLast4 = "\u2022\u2022\u2022\u2022";
      env.phoneHash = "";
      env.notes = "";
      env.locality = "Redacted";
      env.customerReassignNote = void 0;
      env.piiDeletedAtIso = nowIso;
      const { error: updErr } = await supabase.from("bookings").update({
        customer_name: "Customer data deleted",
        customer_email: "deleted",
        notes: encodeLeadEnvelope(env),
        updated_at: nowIso
      }).eq("id", String(r.id));
      if (!updErr) {
        purgedCount += 1;
        progressed += 1;
      }
    }
    if (oldRows.length < LEAD_BATCH_SIZE || progressed === 0) break;
  }
  const currentFunnel = await readLeadFunnelState(supabase);
  const purgeByLabel = actor.source === "cron" ? "cron" : actor.email || actor.uid || "admin";
  await writeLeadFunnelState(
    supabase,
    {
      ...currentFunnel,
      lastPurgeAtIso: nowIso,
      lastPurgeCount: purgedCount,
      lastPurgeBy: purgeByLabel
    },
    purgeByLabel
  );
  if (recordAudit) {
    await recordAudit(
      supabase,
      { uid: actor.uid, email: actor.email || (actor.source === "cron" ? "cron@system" : void 0) },
      {
        action: "lead_retention_purge",
        targetType: "lead",
        targetId: "retention",
        targetLabel: `${retentionDays} days (${actor.source})`,
        details: `Purged personal data from ${purgedCount} lead(s) older than ${retentionDays} days via ${actor.source}.`
      }
    );
  }
  const remainingExpiredCount = await countExpiredPendingPurgeLeads(supabase, retentionDays);
  return {
    ok: true,
    purgedCount,
    remainingExpiredCount,
    retentionDays,
    lastPurgeAtIso: nowIso
  };
}
function serializeLeadForClient(row, env, opts) {
  const createdAtIso = typeof row.created_at === "string" ? row.created_at : (/* @__PURE__ */ new Date()).toISOString();
  const isDeleted = Boolean(env.piiDeletedAtIso);
  const last4 = isDeleted ? "\u2022\u2022\u2022\u2022" : env.phoneLast4 || "\u2022\u2022\u2022\u2022";
  const customerNameMasked = isDeleted ? "Customer data deleted" : `Customer \u2022\u2022\u2022\u2022 ${last4}`;
  const customerPhoneMasked = isDeleted ? "Deleted" : `\u2022\u2022\u2022\u2022\u2022\u2022${last4}`;
  const responseTimeMinutes = computeResponseMinutes(createdAtIso, env.acceptedAtIso);
  const showContact = opts.unlockContact && !isDeleted;
  return {
    id: String(row.id || ""),
    reference: String(row.reference || row.id || ""),
    groupId: env.groupId || String(row.id || ""),
    vendorId: String(row.vendor_id || ""),
    vendorOwnerId: String(row.vendor_owner_id || ""),
    vendorName: String(row.vendor_name || ""),
    vendorSlug: opts.vendorMeta?.slug,
    vendorCity: String(row.vendor_city || ""),
    vendorCategory: String(row.vendor_category || ""),
    vendorPlanTier: opts.vendorMeta?.planTier,
    ...opts.includeVendorWhatsapp && opts.vendorMeta?.whatsappNumber ? { vendorWhatsapp: opts.vendorMeta.whatsappNumber } : {},
    status: env.status,
    isContactUnlocked: showContact,
    customerNameMasked,
    customerPhoneMasked,
    phoneLast4: last4,
    ...showContact ? {
      customerName: env.customerName,
      customerPhone: env.customerPhone
    } : {},
    itemNeeded: env.itemNeeded || String(row.package_name || ""),
    productId: env.productId,
    dateNeeded: env.dateNeeded || String(row.event_date || ""),
    locality: isDeleted ? "Redacted" : env.locality || String(row.vendor_city || ""),
    budgetInr: typeof env.budgetInr === "number" && env.budgetInr > 0 ? env.budgetInr : void 0,
    notes: isDeleted ? void 0 : env.notes,
    consentAcceptedAt: env.consentAcceptedAt,
    consentPolicyVersion: env.consentPolicyVersion || "2026-12-01",
    createdAtIso,
    seenAtIso: env.seenAtIso,
    acceptedAtIso: env.acceptedAtIso,
    repliedAtIso: env.repliedAtIso,
    orderedAtIso: env.orderedAtIso,
    lostAtIso: env.lostAtIso,
    responseTimeMinutes,
    orderValueInr: env.orderValueInr,
    lostReason: env.lostReason,
    spamReported: Boolean(env.spamReported),
    spamReportReason: env.spamReportReason,
    spamReportedAtIso: env.spamReportedAtIso,
    reminderCount: Number(env.reminderCount || 0),
    lastReminderAtIso: env.lastReminderAtIso,
    lastReminderBy: env.lastReminderBy,
    reassignedFromLeadId: env.reassignedFromLeadId,
    reassignedVendorCount: Array.isArray(env.assignedVendorIds) ? Math.max(1, env.assignedVendorIds.length) : 1,
    assignedVendorIds: Array.isArray(env.assignedVendorIds) ? env.assignedVendorIds : [String(row.vendor_id || "")],
    customerReassignNote: env.customerReassignNote,
    piiDeletedAtIso: env.piiDeletedAtIso
  };
}
function buildResponsivenessByVendor(rows) {
  const byVendor = {};
  for (const { row, env } of rows) {
    if (env.spamReported) continue;
    const vid = String(row.vendor_id || "");
    if (!vid) continue;
    if (!byVendor[vid]) {
      byVendor[vid] = { total: 0, accepted: 0, totalAcceptMins: 0, timedAccepts: 0 };
    }
    byVendor[vid].total += 1;
    const isAccepted = Boolean(env.acceptedAtIso) || env.status === "accepted" || env.status === "replied" || env.status === "ordered";
    if (isAccepted) {
      byVendor[vid].accepted += 1;
      const mins = computeResponseMinutes(String(row.created_at || ""), env.acceptedAtIso);
      if (mins !== null) {
        byVendor[vid].totalAcceptMins += mins;
        byVendor[vid].timedAccepts += 1;
      }
    }
  }
  const out = {};
  for (const [vendorId, stats] of Object.entries(byVendor)) {
    out[vendorId] = {
      vendorId,
      totalLeads: stats.total,
      acceptedCount: stats.accepted,
      acceptRatePercent: stats.total > 0 ? Math.round(stats.accepted / stats.total * 100) : null,
      avgAcceptMinutes: stats.timedAccepts > 0 ? Math.round(stats.totalAcceptMins / stats.timedAccepts * 10) / 10 : null
    };
  }
  return out;
}
function extractVendorLeadModeFromCustomLinks(rawCustomLinks) {
  if (!Array.isArray(rawCustomLinks)) return true;
  for (const item of rawCustomLinks) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    if (obj.id === "__fmb_ordering_config__" && obj.config && typeof obj.config === "object") {
      const cfg = obj.config;
      return cfg.leadModeEnabled !== false;
    }
  }
  return true;
}
function formatReminderMessageServer(template, params) {
  const base = (template || "").trim() || DEFAULT_LEAD_REMINDER_TEMPLATE;
  return base.replace(/\{vendor\}/gi, params.vendorName).replace(/\{item\}/gi, params.itemNeeded).replace(/\{date\}/gi, params.dateNeeded).replace(/\{dashboard link\}/gi, params.dashboardUrl).replace(/\{dashboard_link\}/gi, params.dashboardUrl);
}
function safeId(raw) {
  return String(raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}
function registerLeadsRoutes(router, deps) {
  const {
    getSupabase: getSupabase2,
    requireAuth: requireAuth2,
    requireAdmin: requireAdmin2,
    isRootAdmin: isRootAdmin2,
    handleApiError: handleApiError2,
    recordAdminAuditLog: recordAdminAuditLog2,
    verifyFirebaseIdToken: verifyFirebaseIdToken2
  } = deps;
  router.post("/leads/track-open", async (req, res) => {
    try {
      const supabase = getSupabase2();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("lead-open-ip", clientIp),
        15 * 60,
        40
      );
      if (!rl.allowed) {
        return res.json({ ok: true, throttled: true });
      }
      await incrementFormOpenedCount(supabase);
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });
  router.get("/leads/vendor-response-hint/:vendorId", async (req, res) => {
    try {
      const supabase = getSupabase2();
      const vendorId = safeId(req.params.vendorId);
      if (!vendorId) return res.json({ avgReplyHours: null, sampleCount: 0 });
      const { data, error } = await supabase.from("bookings").select("id, vendor_id, notes, created_at").eq("vendor_id", vendorId).like("id", "lead-%").order("created_at", { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      const acceptedMins = [];
      for (const r of data || []) {
        const env = parseLeadEnvelope(r);
        if (!env || env.spamReported || !env.acceptedAtIso) continue;
        const mins = computeResponseMinutes(String(r.created_at || ""), env.acceptedAtIso);
        if (mins !== null) acceptedMins.push(mins);
      }
      if (acceptedMins.length === 0) {
        return res.json({ avgReplyHours: null, sampleCount: 0 });
      }
      const avgMins = acceptedMins.reduce((s, v) => s + v, 0) / acceptedMins.length;
      const avgHours = Math.max(0.5, Math.round(avgMins / 60 * 10) / 10);
      res.json({ avgReplyHours: avgHours, sampleCount: acceptedMins.length });
    } catch {
      res.json({ avgReplyHours: null, sampleCount: 0 });
    }
  });
  router.post("/leads", async (req, res) => {
    try {
      const supabase = getSupabase2();
      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (typeof body.website === "string" && body.website.trim().length > 0) {
        return res.status(400).json({ error: "Unable to submit request." });
      }
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("lead-create-ip", clientIp),
        15 * 60,
        6
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many quote requests from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const phoneCheck = normalizeIndianMobileServer(body.phone);
      if (!phoneCheck.ok) {
        return res.status(400).json({ error: phoneCheck.error });
      }
      const phoneRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("lead-create-phone", phoneCheck.normalized),
        15 * 60,
        3
      );
      if (!phoneRl.allowed) {
        return res.status(429).json({
          error: `You have sent several requests recently. Please try again in ${Math.ceil(phoneRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      if (body.consentAccepted !== true) {
        return res.status(400).json({
          error: "Please tick the consent checkbox to share your request with the vendor and FindMyBites."
        });
      }
      const vendorId = safeId(body.vendorId);
      if (!vendorId) {
        return res.status(400).json({ error: "Please select a valid vendor." });
      }
      const customerName = stripHtmlAndControl(body.name, 80);
      const itemNeeded = stripHtmlAndControl(body.itemNeeded, 160);
      const locality = stripHtmlAndControl(body.locality, 100);
      const notes = stripHtmlAndControl(body.notes, 500);
      const productId = safeId(body.productId) || void 0;
      const dateNeeded = stripHtmlAndControl(body.dateNeeded, 20);
      if (customerName.length < 2) {
        return res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
      }
      if (itemNeeded.length < 2) {
        return res.status(400).json({ error: "Please tell us what you need." });
      }
      if (locality.length < 2) {
        return res.status(400).json({ error: "Please enter your locality or city." });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateNeeded)) {
        return res.status(400).json({ error: "Please select the date needed (YYYY-MM-DD)." });
      }
      const minDateMs = Date.now() - 36 * 60 * 60 * 1e3;
      const maxDateMs = Date.now() + 730 * 24 * 60 * 60 * 1e3;
      const parsedDateMs = Date.parse(`${dateNeeded}T12:00:00Z`);
      if (!Number.isFinite(parsedDateMs) || parsedDateMs < minDateMs || parsedDateMs > maxDateMs) {
        return res.status(400).json({ error: "Please pick a valid upcoming date." });
      }
      if (containsSpam(customerName) || containsSpam(itemNeeded) || containsSpam(locality) || containsSpam(notes)) {
        return res.status(400).json({
          error: "Please remove links or promotional text and describe your order clearly."
        });
      }
      let budgetInr;
      if (body.budgetInr !== void 0 && body.budgetInr !== null && body.budgetInr !== "") {
        const parsedBudget = Math.round(Number(body.budgetInr));
        if (!Number.isFinite(parsedBudget) || parsedBudget < 0 || parsedBudget > 1e7) {
          return res.status(400).json({ error: "Budget must be a valid amount in \u20B9." });
        }
        if (parsedBudget > 0) budgetInr = parsedBudget;
      }
      const leadSettings = await fetchLeadSettings(supabase);
      if (!leadSettings.leadModeMasterEnabled) {
        return res.status(400).json({
          error: "Quote requests are currently turned off. Please contact the vendor directly."
        });
      }
      const { data: vendorRow, error: vendorErr } = await supabase.from("vendors").select("id, owner_id, name, slug, city, category, status, custom_links").eq("id", vendorId).maybeSingle();
      if (vendorErr) throw new Error(vendorErr.message);
      if (!vendorRow || vendorRow.status === "paused") {
        return res.status(404).json({ error: "This store is currently unavailable." });
      }
      if (!extractVendorLeadModeFromCustomLinks(vendorRow.custom_links)) {
        return res.status(400).json({
          error: "This store uses direct WhatsApp enquiries instead of quote forms."
        });
      }
      let customerUid = "lead-guest";
      try {
        const authHeader = String(req.headers?.authorization || "");
        if (authHeader.startsWith("Bearer ") && verifyFirebaseIdToken2) {
          const decoded = await verifyFirebaseIdToken2(authHeader.slice(7).trim());
          if (decoded?.uid) customerUid = decoded.uid;
        }
      } catch {
      }
      const pHash = hashPhone(phoneCheck.normalized);
      const matchingPhoneHashes = new Set(getAllPhoneHashVariants(phoneCheck.normalized));
      const normalizedItemKey = itemNeeded.toLowerCase();
      const thirtyMinsAgoIso = new Date(Date.now() - 30 * 60 * 1e3).toISOString();
      const { data: recentVendorLeads } = await supabase.from("bookings").select("id, reference, notes, created_at").eq("vendor_id", vendorId).like("id", "lead-%").gte("created_at", thirtyMinsAgoIso).limit(50);
      for (const recent of recentVendorLeads || []) {
        const env = parseLeadEnvelope(recent);
        if (!env || env.piiDeletedAtIso) continue;
        if (matchingPhoneHashes.has(env.phoneHash) && (env.itemNeeded || "").trim().toLowerCase() === normalizedItemKey) {
          return res.status(409).json({
            error: `You already sent this quote request to ${String(vendorRow.name)} within the last 30 minutes (Ref: ${String(recent.reference)}).`,
            reference: String(recent.reference)
          });
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const randCode = crypto5.randomBytes(3).toString("hex").toUpperCase();
      const leadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
      const reference = `FMB-L${randCode}`;
      const envelope = {
        v: 1,
        groupId: leadId,
        status: "new",
        customerName,
        customerPhone: phoneCheck.normalized,
        phoneLast4: phoneCheck.last4,
        phoneHash: pHash,
        itemNeeded,
        ...productId ? { productId } : {},
        dateNeeded,
        locality,
        ...budgetInr ? { budgetInr } : {},
        ...notes ? { notes } : {},
        consentAcceptedAt: nowIso,
        consentPolicyVersion: LEAD_POLICY_VERSION,
        reminderCount: 0,
        assignedVendorIds: [String(vendorRow.id)]
      };
      const row = {
        id: leadId,
        reference,
        customer_id: customerUid,
        vendor_id: String(vendorRow.id),
        vendor_owner_id: String(vendorRow.owner_id || "platform"),
        vendor_name: String(vendorRow.name || "Vendor").slice(0, 120),
        vendor_city: String(vendorRow.city || "Hyderabad").slice(0, 120),
        vendor_category: String(vendorRow.category || "Bakers & Cakes").slice(0, 80),
        package_name: itemNeeded.slice(0, 240),
        estimated_usd: budgetInr ? Math.round(budgetInr / 84 * 100) / 100 : 0,
        event_date: dateNeeded,
        guests: 1,
        // Never expose raw customer name/phone in the top-level booking columns
        customer_name: `Customer \u2022\u2022\u2022\u2022 ${phoneCheck.last4}`,
        customer_email: "lead-private",
        notes: encodeLeadEnvelope(envelope),
        status: bookingStatusForLead("new"),
        created_at: nowIso,
        updated_at: nowIso
      };
      const { error: insertErr } = await supabase.from("bookings").insert(row);
      if (insertErr) throw new Error(insertErr.message);
      let avgReplyHours = null;
      const { data: priorVendorLeads } = await supabase.from("bookings").select("id, notes, created_at").eq("vendor_id", vendorId).like("id", "lead-%").limit(100);
      const minsList = [];
      for (const r of priorVendorLeads || []) {
        const env = parseLeadEnvelope(r);
        if (!env || env.spamReported || !env.acceptedAtIso) continue;
        const m = computeResponseMinutes(String(r.created_at || ""), env.acceptedAtIso);
        if (m !== null) minsList.push(m);
      }
      if (minsList.length > 0) {
        const avgMins = minsList.reduce((a, b) => a + b, 0) / minsList.length;
        avgReplyHours = Math.max(0.5, Math.round(avgMins / 60 * 10) / 10);
      }
      res.status(201).json({
        ok: true,
        leadId,
        reference,
        vendorName: String(vendorRow.name),
        avgReplyHours
      });
    } catch (err) {
      handleApiError2(res, err, "Could not submit your quote request. Please try again.");
    }
  });
  router.get("/leads/vendor", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const vendorQuery = admin ? supabase.from("vendors").select("id, owner_id, slug, plan_tier, name, custom_links").limit(300) : supabase.from("vendors").select("id, owner_id, slug, plan_tier, name, custom_links").eq("owner_id", user.uid);
      const { data: vendorRows } = await vendorQuery;
      const vendorMap = /* @__PURE__ */ new Map();
      let leadTermsRequired = false;
      for (const v of vendorRows || []) {
        vendorMap.set(String(v.id), {
          slug: typeof v.slug === "string" ? v.slug : void 0,
          planTier: typeof v.plan_tier === "string" ? v.plan_tier : "free"
        });
        if (!admin && !extractVendorLeadTerms(v.custom_links).leadTermsAcceptedAt) {
          leadTermsRequired = true;
        }
      }
      let leadsQuery = supabase.from("bookings").select("*").like("id", "lead-%").order("created_at", { ascending: false }).limit(300);
      if (!admin) {
        leadsQuery = leadsQuery.eq("vendor_owner_id", user.uid);
      }
      const { data, error } = await leadsQuery;
      if (error) throw new Error(error.message);
      const leadSettings = await fetchLeadSettings(supabase);
      const parsedEntries = [];
      for (const r of data || []) {
        const env = parseLeadEnvelope(r);
        if (!env) continue;
        parsedEntries.push({ row: r, env });
      }
      const leads = parsedEntries.map(({ row, env }) => {
        const unlocked = env.status === "accepted" || env.status === "replied" || env.status === "ordered" || Boolean(env.acceptedAtIso);
        return serializeLeadForClient(row, env, {
          unlockContact: unlocked,
          vendorMeta: vendorMap.get(String(row.vendor_id || "")),
          includeVendorWhatsapp: false
        });
      });
      leads.sort((a, b) => {
        const aNew = a.status === "new" ? 0 : 1;
        const bNew = b.status === "new" ? 0 : 1;
        if (aNew !== bNew) return aNew - bNew;
        return Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso);
      });
      const newCount = leads.filter((l) => l.status === "new").length;
      const responsiveness = buildResponsivenessByVendor(parsedEntries);
      res.json({
        leads,
        newCount,
        unlockMode: leadSettings.leadUnlockMode,
        responsiveness,
        leadTermsRequired
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to load your leads.");
    }
  });
  router.post("/leads/:leadId/seen", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith("lead-")) {
        return res.status(400).json({ error: "Invalid lead ID." });
      }
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      if (env.status === "new") {
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        env.status = "seen";
        env.seenAtIso = env.seenAtIso || nowIso;
        const { error: updErr } = await supabase.from("bookings").update({
          notes: encodeLeadEnvelope(env),
          status: bookingStatusForLead("seen"),
          updated_at: nowIso
        }).eq("id", leadId);
        if (updErr) throw new Error(updErr.message);
      }
      res.json({
        lead: serializeLeadForClient(row, env, {
          unlockContact: Boolean(env.acceptedAtIso)
        })
      });
    } catch (err) {
      handleApiError2(res, err, "Could not mark lead as seen.");
    }
  });
  router.post("/leads/:leadId/accept", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith("lead-")) {
        return res.status(400).json({ error: "Invalid lead ID." });
      }
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: "Customer personal data for this lead has been deleted." });
      }
      const leadSettings = await fetchLeadSettings(supabase);
      if (!admin && !env.acceptedAtIso) {
        const { data: vendorRow } = await supabase.from("vendors").select("plan_tier, custom_links").eq("id", String(row.vendor_id)).maybeSingle();
        const leadTerms = extractVendorLeadTerms(vendorRow?.custom_links);
        if (!leadTerms.leadTermsAcceptedAt) {
          return res.status(403).json({
            error: "Please accept our updated Terms about quote requests (leads) before accepting a lead.",
            code: "LEAD_TERMS_REQUIRED"
          });
        }
        if (leadSettings.leadUnlockMode === "paid") {
          return res.status(403).json({
            error: "Paid lead unlock mode is currently a placeholder and not yet active. Please contact FindMyBites admin."
          });
        }
        if (leadSettings.leadUnlockMode === "business_only") {
          const tier = String(vendorRow?.plan_tier || "free").toLowerCase();
          if (tier !== "business" && tier !== "pro") {
            return res.status(403).json({
              error: "Lead contact unlock is currently set to Business Plan vendors only. Upgrade to Business Plan to unlock customer contact details."
            });
          }
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (!env.seenAtIso) env.seenAtIso = nowIso;
      if (!env.acceptedAtIso) env.acceptedAtIso = nowIso;
      if (env.status === "new" || env.status === "seen") {
        env.status = "accepted";
      }
      const { error: updErr } = await supabase.from("bookings").update({
        notes: encodeLeadEnvelope(env),
        status: bookingStatusForLead(env.status),
        updated_at: nowIso
      }).eq("id", leadId);
      if (updErr) throw new Error(updErr.message);
      res.json({
        lead: serializeLeadForClient(row, env, {
          unlockContact: true
        })
      });
    } catch (err) {
      handleApiError2(res, err, "Could not accept this lead.");
    }
  });
  router.patch("/leads/:leadId/status", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith("lead-")) {
        return res.status(400).json({ error: "Invalid lead ID." });
      }
      const nextStatus = req.body?.status;
      if (nextStatus !== "replied" && nextStatus !== "ordered" && nextStatus !== "lost") {
        return res.status(400).json({ error: "Status must be replied, ordered, or lost." });
      }
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      if ((nextStatus === "replied" || nextStatus === "ordered") && !env.acceptedAtIso) {
        return res.status(400).json({ error: "Please accept the lead first before marking it replied or ordered." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      env.status = nextStatus;
      if (nextStatus === "replied") {
        env.repliedAtIso = env.repliedAtIso || nowIso;
      } else if (nextStatus === "ordered") {
        env.repliedAtIso = env.repliedAtIso || nowIso;
        env.orderedAtIso = nowIso;
        if (req.body?.orderValueInr !== void 0 && req.body?.orderValueInr !== null && req.body?.orderValueInr !== "") {
          const val = Math.round(Number(req.body.orderValueInr));
          if (!Number.isFinite(val) || val < 0 || val > 1e7) {
            return res.status(400).json({ error: "Order value must be a valid \u20B9 amount." });
          }
          if (val > 0) env.orderValueInr = val;
        }
      } else if (nextStatus === "lost") {
        env.lostAtIso = nowIso;
        const reason = stripHtmlAndControl(req.body?.lostReason, 200);
        if (reason) env.lostReason = reason;
      }
      const { error: updErr } = await supabase.from("bookings").update({
        notes: encodeLeadEnvelope(env),
        status: bookingStatusForLead(env.status),
        updated_at: nowIso
      }).eq("id", leadId);
      if (updErr) throw new Error(updErr.message);
      res.json({
        lead: serializeLeadForClient(row, env, {
          unlockContact: Boolean(env.acceptedAtIso)
        })
      });
    } catch (err) {
      handleApiError2(res, err, "Could not update lead status.");
    }
  });
  router.post("/leads/:leadId/report-spam", requireAuth2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const user = req.user;
      const admin = isRootAdmin2(user);
      const leadId = safeId(req.params.leadId);
      if (!leadId.startsWith("lead-")) {
        return res.status(400).json({ error: "Invalid lead ID." });
      }
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      if (!admin && row.vendor_owner_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const reason = stripHtmlAndControl(req.body?.reason, 200) || "Reported as spam by vendor";
      env.spamReported = true;
      env.spamReportReason = reason;
      env.spamReportedAtIso = nowIso;
      env.status = "lost";
      env.lostAtIso = env.lostAtIso || nowIso;
      env.lostReason = env.lostReason || "Reported as spam";
      const { error: updErr } = await supabase.from("bookings").update({
        notes: encodeLeadEnvelope(env),
        status: bookingStatusForLead("lost"),
        updated_at: nowIso
      }).eq("id", leadId);
      if (updErr) throw new Error(updErr.message);
      await recordAdminAuditLog2(supabase, user, {
        action: "lead_reported_spam",
        targetType: "lead",
        targetId: leadId,
        targetLabel: `${String(row.reference)} \xB7 ${String(row.vendor_name)}`,
        details: `Customer \u2022\u2022\u2022\u2022 ${env.phoneLast4} \xB7 reason=${reason}`
      });
      res.json({
        ok: true,
        lead: serializeLeadForClient(row, env, {
          unlockContact: Boolean(env.acceptedAtIso)
        })
      });
    } catch (err) {
      handleApiError2(res, err, "Could not report lead as spam.");
    }
  });
  router.get("/leads/admin", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const page = Math.max(1, Math.floor(Number(req.query?.page) || 1));
      const pageSize = Math.max(1, Math.min(200, Math.floor(Number(req.query?.pageSize) || 50)));
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const [
        { data: pageBookingRows, error, count: totalLeadCount },
        { data: vendorRows },
        leadSettings,
        funnelState
      ] = await Promise.all([
        supabase.from("bookings").select("*", { count: "exact" }).like("id", "lead-%").order("created_at", { ascending: false }).range(from, to),
        supabase.from("vendors").select("id, slug, plan_tier, whatsapp_number, name, city, status, custom_links").limit(500),
        fetchLeadSettings(supabase),
        readLeadFunnelState(supabase)
      ]);
      if (error) throw new Error(error.message);
      const expiredPendingPurgeCount = await countExpiredPendingPurgeLeads(
        supabase,
        leadSettings.leadRetentionDays
      );
      const vendorMap = /* @__PURE__ */ new Map();
      const vendorTerms = [];
      for (const v of vendorRows || []) {
        const vid = String(v.id);
        const planTier = typeof v.plan_tier === "string" ? v.plan_tier : "free";
        vendorMap.set(vid, {
          slug: typeof v.slug === "string" ? v.slug : void 0,
          planTier,
          whatsappNumber: typeof v.whatsapp_number === "string" ? v.whatsapp_number : void 0
        });
        const lt = extractVendorLeadTerms(v.custom_links);
        vendorTerms.push({
          vendorId: vid,
          vendorName: typeof v.name === "string" ? v.name : "Vendor",
          city: typeof v.city === "string" ? v.city : "",
          status: typeof v.status === "string" ? v.status : "active",
          planTier,
          leadTermsAcceptedAt: lt.leadTermsAcceptedAt,
          leadTermsVersion: lt.leadTermsVersion
        });
      }
      vendorTerms.sort((a, b) => {
        const aAcc = a.leadTermsAcceptedAt ? 1 : 0;
        const bAcc = b.leadTermsAcceptedAt ? 1 : 0;
        if (aAcc !== bAcc) return aAcc - bAcc;
        return a.vendorName.localeCompare(b.vendorName);
      });
      const pageEntries = [];
      for (const r of pageBookingRows || []) {
        const env = parseLeadEnvelope(r);
        if (!env) continue;
        pageEntries.push({ row: r, env });
      }
      const summaryEntries = [];
      let scanOffset = 0;
      const scanBatch = 500;
      for (let b = 0; b < 20; b += 1) {
        const { data: scanRows, error: scanErr } = await supabase.from("bookings").select("id, vendor_id, vendor_name, notes, created_at").like("id", "lead-%").order("created_at", { ascending: false }).range(scanOffset, scanOffset + scanBatch - 1);
        if (scanErr || !Array.isArray(scanRows) || scanRows.length === 0) break;
        for (const r of scanRows) {
          const env = parseLeadEnvelope(r);
          if (env) summaryEntries.push({ row: r, env });
        }
        if (scanRows.length < scanBatch) break;
        scanOffset += scanBatch;
      }
      const submittedGroups = /* @__PURE__ */ new Set();
      const acceptedGroups = /* @__PURE__ */ new Set();
      const repliedGroups = /* @__PURE__ */ new Set();
      const orderedGroups = /* @__PURE__ */ new Set();
      for (const { row, env } of summaryEntries) {
        const gid = env.groupId || String(row.id);
        submittedGroups.add(gid);
        if (env.acceptedAtIso || env.status === "accepted" || env.status === "replied" || env.status === "ordered") {
          acceptedGroups.add(gid);
        }
        if (env.repliedAtIso || env.status === "replied" || env.status === "ordered") {
          repliedGroups.add(gid);
        }
        if (env.orderedAtIso || env.status === "ordered") {
          orderedGroups.add(gid);
        }
      }
      const leads = pageEntries.map(
        ({ row, env }) => serializeLeadForClient(row, env, {
          unlockContact: false,
          vendorMeta: vendorMap.get(String(row.vendor_id || "")),
          includeVendorWhatsapp: true
        })
      );
      const responsiveness = buildResponsivenessByVendor(summaryEntries);
      const total = typeof totalLeadCount === "number" ? totalLeadCount : summaryEntries.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      res.json({
        leads,
        pagination: {
          page,
          pageSize,
          total,
          totalPages,
          hasMore: from + leads.length < total
        },
        funnel: {
          formOpened: funnelState.formOpened,
          submitted: submittedGroups.size,
          accepted: acceptedGroups.size,
          replied: repliedGroups.size,
          ordered: orderedGroups.size
        },
        responsiveness,
        settings: leadSettings,
        retention: {
          retentionDays: leadSettings.leadRetentionDays,
          expiredPendingPurgeCount,
          lastPurgeAtIso: funnelState.lastPurgeAtIso,
          lastPurgeCount: funnelState.lastPurgeCount,
          lastPurgeBy: funnelState.lastPurgeBy
        },
        vendorTerms
      });
    } catch (err) {
      handleApiError2(res, err, "Failed to load admin leads.");
    }
  });
  router.post("/leads/admin/:leadId/reveal", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const leadId = safeId(req.params.leadId);
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      if (env.piiDeletedAtIso) {
        return res.status(410).json({ error: "Customer personal data has been deleted for this lead." });
      }
      await recordAdminAuditLog2(supabase, req.user, {
        action: "lead_contact_revealed",
        targetType: "lead",
        targetId: leadId,
        targetLabel: `${String(row.reference)} \xB7 ${String(row.vendor_name)}`,
        details: `Admin revealed masked contact Customer \u2022\u2022\u2022\u2022 ${env.phoneLast4}`
      });
      res.json({
        customerName: env.customerName,
        customerPhone: env.customerPhone
      });
    } catch (err) {
      handleApiError2(res, err, "Could not reveal lead contact.");
    }
  });
  router.post("/leads/admin/:leadId/remind", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const leadId = safeId(req.params.leadId);
      const { data: row, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ error: "Lead not found." });
      const env = parseLeadEnvelope(row);
      if (!env) return res.status(400).json({ error: "Invalid lead record." });
      const [{ data: vendorRow }, leadSettings] = await Promise.all([
        supabase.from("vendors").select("id, name, whatsapp_number, slug, plan_tier").eq("id", String(row.vendor_id)).maybeSingle(),
        fetchLeadSettings(supabase)
      ]);
      const rawWa = String(vendorRow?.whatsapp_number || "").replace(/\D/g, "");
      const waDigits = rawWa.length === 10 ? `91${rawWa}` : rawWa;
      if (waDigits.length < 10) {
        return res.status(400).json({ error: "Vendor does not have a valid WhatsApp number registered." });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const actorLabel = req.user?.email || req.user?.uid || "admin";
      env.reminderCount = Number(env.reminderCount || 0) + 1;
      env.lastReminderAtIso = nowIso;
      env.lastReminderBy = actorLabel;
      const { error: updErr } = await supabase.from("bookings").update({
        notes: encodeLeadEnvelope(env),
        updated_at: nowIso
      }).eq("id", leadId);
      if (updErr) throw new Error(updErr.message);
      const message = formatReminderMessageServer(leadSettings.leadReminderTemplate, {
        vendorName: String(vendorRow?.name || row.vendor_name || "Partner"),
        itemNeeded: env.itemNeeded || String(row.package_name || "Order enquiry"),
        dateNeeded: env.dateNeeded || String(row.event_date || ""),
        dashboardUrl: leadSettings.leadDashboardUrl || DEFAULT_LEAD_DASHBOARD_URL
      });
      const waUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
      await recordAdminAuditLog2(supabase, req.user, {
        action: "lead_vendor_reminded",
        targetType: "lead",
        targetId: leadId,
        targetLabel: `${String(row.reference)} \xB7 ${String(row.vendor_name)}`,
        details: `reminder #${env.reminderCount} by ${actorLabel} at ${nowIso} \xB7 item=${env.itemNeeded.slice(0, 60)}`
      });
      res.json({
        ok: true,
        waUrl,
        message,
        reminderCount: env.reminderCount,
        lastReminderAtIso: nowIso,
        lastReminderBy: actorLabel
      });
    } catch (err) {
      handleApiError2(res, err, "Could not log vendor reminder.");
    }
  });
  router.post("/leads/admin/:leadId/reassign", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const leadId = safeId(req.params.leadId);
      const rawTargets = Array.isArray(req.body?.targetVendorIds) ? req.body.targetVendorIds : [];
      const targetVendorIds = Array.from(
        new Set(
          rawTargets.map((id) => safeId(id)).filter((s) => Boolean(s))
        )
      ).slice(0, 2);
      if (targetVendorIds.length === 0) {
        return res.status(400).json({ error: "Select 1 or 2 suitable vendors to reassign this lead to." });
      }
      const { data: sourceRow, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!sourceRow) return res.status(404).json({ error: "Lead not found." });
      const sourceEnv = parseLeadEnvelope(sourceRow);
      if (!sourceEnv) return res.status(400).json({ error: "Invalid lead record." });
      if (sourceEnv.piiDeletedAtIso) {
        return res.status(410).json({ error: "Cannot reassign a lead whose customer data was deleted." });
      }
      const groupId = safeId(sourceEnv.groupId || leadId);
      const groupRows = [];
      const existingVendorIds = /* @__PURE__ */ new Set();
      const seenGroupRowIds = /* @__PURE__ */ new Set();
      const escapedGroup = escapeLikePattern(groupId);
      let groupOffset = 0;
      for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
        const { data: matchedRows, error: groupErr } = await supabase.from("bookings").select("*").like("id", "lead-%").or(`id.eq.${groupId},notes.ilike.%"groupId":"${escapedGroup}"%`).order("created_at", { ascending: true }).range(groupOffset, groupOffset + LEAD_BATCH_SIZE - 1);
        if (groupErr) throw new Error(groupErr.message);
        if (!matchedRows || matchedRows.length === 0) break;
        for (const r of matchedRows) {
          const rid = String(r.id);
          if (seenGroupRowIds.has(rid)) continue;
          const env = parseLeadEnvelope(r);
          if (!env) continue;
          if ((env.groupId || rid) === groupId) {
            seenGroupRowIds.add(rid);
            groupRows.push({ row: r, env });
            existingVendorIds.add(String(r.vendor_id));
          }
        }
        if (matchedRows.length < LEAD_BATCH_SIZE) break;
        groupOffset += LEAD_BATCH_SIZE;
      }
      const freshTargets = targetVendorIds.filter((vid) => !existingVendorIds.has(vid));
      if (freshTargets.length === 0) {
        return res.status(400).json({ error: "Selected vendor(s) already received this lead." });
      }
      if (existingVendorIds.size + freshTargets.length > 3) {
        const remaining = Math.max(0, 3 - existingVendorIds.size);
        return res.status(400).json({
          error: remaining === 0 ? "This lead has already reached the maximum of 3 vendors." : `A lead can be assigned to at most 3 vendors total. You can add at most ${remaining} more vendor(s).`
        });
      }
      const { data: targetVendors, error: vErr } = await supabase.from("vendors").select("id, owner_id, name, slug, city, category, status, plan_tier, whatsapp_number").in("id", freshTargets);
      if (vErr) throw new Error(vErr.message);
      if (!targetVendors || targetVendors.length === 0) {
        return res.status(404).json({ error: "Target vendor(s) not found." });
      }
      const customerNote = stripHtmlAndControl(req.body?.customerNote, 300) || `Hi! Your FindMyBites request (${String(sourceRow.reference)}) for "${sourceEnv.itemNeeded}" was also shared with ${targetVendors.map((v) => String(v.name)).join(" & ")} so you get a faster reply.`;
      const updatedAssignedIds = Array.from(
        /* @__PURE__ */ new Set([...existingVendorIds, ...targetVendors.map((v) => String(v.id))])
      );
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const createdLeads = [];
      for (const tv of targetVendors) {
        const randCode = crypto5.randomBytes(3).toString("hex").toUpperCase();
        const newLeadId = `lead-${Date.now()}-${randCode.toLowerCase()}`;
        const newRef = `${String(sourceRow.reference)}-R${updatedAssignedIds.indexOf(String(tv.id))}`;
        const clonedEnv = {
          v: 1,
          groupId,
          status: "new",
          customerName: sourceEnv.customerName,
          customerPhone: sourceEnv.customerPhone,
          phoneLast4: sourceEnv.phoneLast4,
          phoneHash: sourceEnv.phoneHash,
          itemNeeded: sourceEnv.itemNeeded,
          ...sourceEnv.productId ? { productId: sourceEnv.productId } : {},
          dateNeeded: sourceEnv.dateNeeded,
          locality: sourceEnv.locality,
          ...sourceEnv.budgetInr ? { budgetInr: sourceEnv.budgetInr } : {},
          ...sourceEnv.notes ? { notes: sourceEnv.notes } : {},
          consentAcceptedAt: sourceEnv.consentAcceptedAt,
          consentPolicyVersion: sourceEnv.consentPolicyVersion,
          reminderCount: 0,
          reassignedFromLeadId: leadId,
          assignedVendorIds: updatedAssignedIds,
          customerReassignNote: customerNote
        };
        const insertRow = {
          id: newLeadId,
          reference: newRef,
          customer_id: String(sourceRow.customer_id || "lead-guest"),
          vendor_id: String(tv.id),
          vendor_owner_id: String(tv.owner_id || "platform"),
          vendor_name: String(tv.name || "Vendor").slice(0, 120),
          vendor_city: String(tv.city || sourceRow.vendor_city || "Hyderabad").slice(0, 120),
          vendor_category: String(tv.category || sourceRow.vendor_category || "Bakers & Cakes").slice(0, 80),
          package_name: sourceEnv.itemNeeded.slice(0, 240),
          estimated_usd: Number(sourceRow.estimated_usd || 0),
          event_date: sourceEnv.dateNeeded,
          guests: 1,
          customer_name: `Customer \u2022\u2022\u2022\u2022 ${sourceEnv.phoneLast4}`,
          customer_email: "lead-private",
          notes: encodeLeadEnvelope(clonedEnv),
          status: bookingStatusForLead("new"),
          created_at: nowIso,
          updated_at: nowIso
        };
        const { error: insErr } = await supabase.from("bookings").insert(insertRow);
        if (insErr) throw new Error(insErr.message);
        createdLeads.push(
          serializeLeadForClient(insertRow, clonedEnv, {
            unlockContact: false,
            vendorMeta: {
              slug: typeof tv.slug === "string" ? tv.slug : void 0,
              planTier: typeof tv.plan_tier === "string" ? tv.plan_tier : "free",
              whatsappNumber: typeof tv.whatsapp_number === "string" ? tv.whatsapp_number : void 0
            },
            includeVendorWhatsapp: true
          })
        );
      }
      for (const gr of groupRows) {
        gr.env.assignedVendorIds = updatedAssignedIds;
        gr.env.customerReassignNote = customerNote;
        await supabase.from("bookings").update({ notes: encodeLeadEnvelope(gr.env), updated_at: nowIso }).eq("id", String(gr.row.id));
      }
      await recordAdminAuditLog2(supabase, req.user, {
        action: "lead_reassigned",
        targetType: "lead",
        targetId: leadId,
        targetLabel: `${String(sourceRow.reference)} -> ${targetVendors.map((v) => String(v.name)).join(", ")}`,
        details: `Assigned to ${updatedAssignedIds.length}/3 vendors total. Customer note saved.`
      });
      res.json({
        ok: true,
        createdLeads,
        assignedVendorCount: updatedAssignedIds.length,
        customerNote
      });
    } catch (err) {
      handleApiError2(res, err, "Could not reassign lead.");
    }
  });
  router.post("/leads/admin/:leadId/delete-pii", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const leadId = safeId(req.params.leadId);
      const deleteAllMatchingCustomer = req.body?.deleteAllForCustomer !== false;
      const { data: targetRow, error } = await supabase.from("bookings").select("*").eq("id", leadId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!targetRow) return res.status(404).json({ error: "Lead not found." });
      const targetEnv = parseLeadEnvelope(targetRow);
      if (!targetEnv) return res.status(400).json({ error: "Invalid lead record." });
      const targetHashes = /* @__PURE__ */ new Set();
      if (targetEnv.phoneHash) targetHashes.add(targetEnv.phoneHash);
      if (targetEnv.customerPhone) {
        for (const h of getAllPhoneHashVariants(targetEnv.customerPhone)) {
          if (h) targetHashes.add(h);
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let redactedCount = 0;
      const rowsToRedact = [];
      const seenRedactIds = /* @__PURE__ */ new Set();
      const pushRedactRow = (row, env) => {
        const rid = String(row.id);
        if (seenRedactIds.has(rid)) return;
        seenRedactIds.add(rid);
        rowsToRedact.push({ row, env });
      };
      pushRedactRow(targetRow, targetEnv);
      if (deleteAllMatchingCustomer && targetHashes.size > 0) {
        const safeHashes = Array.from(targetHashes).filter((h) => /^[a-f0-9]{16,64}$/i.test(h));
        if (safeHashes.length > 0) {
          const orFilter = safeHashes.map((h) => `notes.ilike.%"phoneHash":"${escapeLikePattern(h)}"%`).join(",");
          let piiOffset = 0;
          for (let page = 0; page < LEAD_MAX_PURGE_BATCHES; page += 1) {
            const { data: matchedRows, error: matchErr } = await supabase.from("bookings").select("*").like("id", "lead-%").neq("customer_email", "deleted").or(orFilter).order("created_at", { ascending: true }).range(piiOffset, piiOffset + LEAD_BATCH_SIZE - 1);
            if (matchErr) throw new Error(matchErr.message);
            if (!matchedRows || matchedRows.length === 0) break;
            for (const r of matchedRows) {
              const env = parseLeadEnvelope(r);
              if (!env) continue;
              if (env.phoneHash && targetHashes.has(env.phoneHash)) {
                pushRedactRow(r, env);
              }
            }
            if (matchedRows.length < LEAD_BATCH_SIZE) break;
            piiOffset += LEAD_BATCH_SIZE;
          }
        }
      }
      for (const { row, env } of rowsToRedact) {
        if (env.piiDeletedAtIso) continue;
        env.customerName = "[Deleted]";
        env.customerPhone = "";
        env.phoneLast4 = "\u2022\u2022\u2022\u2022";
        env.phoneHash = "";
        env.notes = "";
        env.locality = "Redacted";
        env.customerReassignNote = void 0;
        env.piiDeletedAtIso = nowIso;
        const { error: updErr } = await supabase.from("bookings").update({
          customer_name: "Customer data deleted",
          customer_email: "deleted",
          notes: encodeLeadEnvelope(env),
          updated_at: nowIso
        }).eq("id", String(row.id));
        if (updErr) throw new Error(updErr.message);
        redactedCount += 1;
      }
      await recordAdminAuditLog2(supabase, req.user, {
        action: "lead_customer_data_deleted",
        targetType: "lead",
        targetId: leadId,
        targetLabel: String(targetRow.reference || leadId),
        details: `Redacted customer personal data across ${redactedCount} lead record(s).`
      });
      res.json({ ok: true, redactedCount });
    } catch (err) {
      handleApiError2(res, err, "Could not delete customer data.");
    }
  });
  router.post("/leads/admin/purge-expired", requireAdmin2, async (req, res) => {
    try {
      const supabase = getSupabase2();
      const result = await runLeadRetentionPurge(
        supabase,
        {
          uid: req.user?.uid || "admin",
          email: req.user?.email,
          source: "admin"
        },
        recordAdminAuditLog2
      );
      res.json(result);
    } catch (err) {
      handleApiError2(res, err, "Could not purge expired lead personal data.");
    }
  });
  const handleCronPurge = async (req, res) => {
    try {
      const supabase = getSupabase2();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rateCheck = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("lead-retention-cron", clientIp),
        3600,
        12
      );
      if (!rateCheck.allowed) {
        return res.status(429).json({ error: "Too many purge attempts. Try again later." });
      }
      const authCheck = verifyCronSecretHeader(req.headers || {});
      if (!authCheck.ok) {
        return res.status(authCheck.status).json({ error: authCheck.error });
      }
      const result = await runLeadRetentionPurge(
        supabase,
        { uid: "cron", email: "cron@system", source: "cron" },
        recordAdminAuditLog2
      );
      res.json(result);
    } catch (err) {
      handleApiError2(res, err, "Could not complete scheduled retention purge.");
    }
  };
  router.get("/leads/cron/purge-expired", handleCronPurge);
  router.post("/leads/cron/purge-expired", handleCronPurge);
}

// src/utils/shopVisibility.ts
var CATERING_OR_LIVE_COUNTER_RE = /\b(catering|live\s+counters?)\b/i;
var PER_GUEST_UNIT_RE = /\b(per\s*(guest|plate|pax|person|head)|serves\s*1\s*pax)\b|\/\s*(guest|plate|pax|person)\b/i;
var ADDON_MENU_RE = /\b(add[\s-]?ons?)\b/i;
var PACKAGE_NAME_RE = /\b(package|hamper|combo|party\s+pack|gift\s+box|meal\s+box|snack\s+box)\b/i;
var PLACEHOLDER_IMAGE_PATTERNS = [
  "/src/assets/images/",
  "cat-bakers.png",
  "images.unsplash.com",
  "unsplash.com/",
  "images.pexels.com",
  "pexels.com/",
  "pixabay.com/",
  "placeholder",
  "og-cover.png",
  "data:image/svg+xml"
];
function isValidShopItemType(val) {
  return val === "product" || val === "menu_item" || val === "package";
}
function isValidVendorShopVisibility(val) {
  return val === "selected_items" || val === "hide_all";
}
function getVendorShopVisibility(vendor) {
  if (!vendor) return "selected_items";
  if (vendor.shopVisibility === "hide_all") return "hide_all";
  if (vendor.orderingConfig?.shopVisibility === "hide_all") return "hide_all";
  return "selected_items";
}
function isCateringOrLiveCounterVendor(vendor) {
  if (!vendor) return false;
  const cats = [vendor.category || "", ...Array.isArray(vendor.extraCategories) ? vendor.extraCategories : []];
  return cats.some((c) => CATERING_OR_LIVE_COUNTER_RE.test(c));
}
function getProductPhotoStatus(image) {
  const trimmed = typeof image === "string" ? image.trim() : "";
  if (!trimmed) return "missing";
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_IMAGE_PATTERNS.some((pat) => lower.includes(pat))) {
    return "placeholder";
  }
  if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("data:image/") || lower.startsWith("/")) {
    return "real";
  }
  return "placeholder";
}
function hasRealProductPhoto(image) {
  return getProductPhotoStatus(image) === "real";
}
function getEffectiveProductPriceUsd(product) {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const validPrices = product.variants.map((v) => Number(v?.priceUsd)).filter((n) => Number.isFinite(n) && n > 0);
    if (validPrices.length > 0) {
      return Math.min(...validPrices);
    }
  }
  const base = Number(product.priceUsd);
  return Number.isFinite(base) && base > 0 ? base : 0;
}
function detectPerGuestUnit(product) {
  if (!product) return null;
  const serves = (product.serves || "").trim();
  const name = (product.name || "").trim();
  const section = (product.menuSection || "").trim();
  const combined = `${serves} ${name} ${section}`;
  if (/\bper\s*plate\b|\/\s*plate\b/i.test(combined)) return "plate";
  if (/\bper\s*(guest|person|head)\b|\/\s*(guest|person)\b/i.test(combined)) return "guest";
  if (product.unitType === "pax" || /\b(per\s*pax|serves\s*1\s*pax)\b|\/\s*pax\b/i.test(combined)) {
    return "pax";
  }
  return null;
}
function isPerGuestPriced(product) {
  if (!product) return false;
  if (product.unitType === "pax") return true;
  const combined = `${product.serves || ""} ${product.name || ""} ${product.menuSection || ""}`;
  return PER_GUEST_UNIT_RE.test(combined);
}
function inferProductItemType(vendor, product) {
  if (!product) return "product";
  if (isValidShopItemType(product.itemType)) {
    return product.itemType;
  }
  if (product.isPackage === true) {
    return "package";
  }
  const sectionText = `${product.menuSection || ""} ${product.builderSection || ""}`;
  if (isCateringOrLiveCounterVendor(vendor) || isPerGuestPriced(product) || ADDON_MENU_RE.test(sectionText) || ADDON_MENU_RE.test(product.name || "")) {
    return "menu_item";
  }
  if (PACKAGE_NAME_RE.test(product.name || "")) {
    return "package";
  }
  return "product";
}
function resolveProductShowInShop(vendor, product) {
  if (!product) return false;
  if (typeof product.showInShop === "boolean") {
    return product.showInShop;
  }
  const inferredType = inferProductItemType(vendor, product);
  if (inferredType === "menu_item" || isCateringOrLiveCounterVendor(vendor) || isPerGuestPriced(product)) {
    return false;
  }
  const hasName = Boolean((product.name || "").trim());
  const hasPhoto = hasRealProductPhoto(product.image);
  const hasPrice = getEffectiveProductPriceUsd(product) > 0;
  return hasName && hasPhoto && hasPrice;
}
function isLiveNonDemoVendor(vendor) {
  if (!vendor) return false;
  if (vendor.isDemo) return false;
  if (vendor.status === "paused" || vendor.status === "pending_review") return false;
  return true;
}
function getProductShopEligibility(vendor, product) {
  const itemType = inferProductItemType(vendor, product);
  const isExplicitShowInShop = typeof product?.showInShop === "boolean";
  const effectiveShowInShop = resolveProductShowInShop(vendor, product);
  const photoStatus = getProductPhotoStatus(product?.image);
  const effectivePriceUsd = getEffectiveProductPriceUsd(product);
  const priceStatus = effectivePriceUsd > 0 ? "real" : "missing";
  const perGuestUnit = detectPerGuestUnit(product);
  const isPerGuest = Boolean(perGuestUnit) || isPerGuestPriced(product);
  const vendorShopVisibility = getVendorShopVisibility(vendor);
  const adminHidden = product?.adminHiddenFromShop === true;
  const adminHiddenReason = product?.adminHiddenReason?.trim() || void 0;
  const adminFeatured = product?.adminFeaturedInShop === true;
  const reasons = [];
  if (!isLiveNonDemoVendor(vendor)) {
    reasons.push(vendor?.isDemo ? "Demo store" : "Store not active");
  }
  if (vendorShopVisibility === "hide_all") {
    reasons.push("Store hidden from Shop");
  }
  if (adminHidden) {
    reasons.push(adminHiddenReason ? `Admin hidden: ${adminHiddenReason}` : "Hidden by admin");
  }
  if (!effectiveShowInShop) {
    reasons.push(
      itemType === "menu_item" && !isExplicitShowInShop ? "Menu item (store page only by default)" : "Show in Shop is OFF"
    );
  }
  if (product?.inStock === false) {
    reasons.push("Sold out");
  }
  if (!(product?.name || "").trim()) {
    reasons.push("Missing product name");
  }
  if (photoStatus === "missing") {
    reasons.push("Missing product photo");
  } else if (photoStatus === "placeholder") {
    reasons.push("Placeholder or stock photo");
  }
  if (priceStatus === "missing") {
    reasons.push("Missing price");
  }
  return {
    shownInShop: reasons.length === 0,
    itemType,
    effectiveShowInShop,
    isExplicitShowInShop,
    photoStatus,
    priceStatus,
    effectivePriceUsd,
    isPerGuest,
    perGuestUnit,
    vendorShopVisibility,
    adminHidden,
    adminHiddenReason,
    adminFeatured,
    reasons
  };
}
function isProductShownInShop(vendor, product) {
  return getProductShopEligibility(vendor, product).shownInShop;
}
function formatPerGuestPriceLabel(formattedPrice, product) {
  const unit = detectPerGuestUnit(product);
  const unitWord = unit === "plate" ? "per plate" : "per guest";
  const minQty = typeof product?.minOrderQty === "number" && Number.isFinite(product.minOrderQty) && product.minOrderQty > 1 ? Math.round(product.minOrderQty) : null;
  if (minQty) {
    const noun = unit === "plate" ? "plates" : "guests";
    return `${formattedPrice} ${unitWord}, minimum ${minQty} ${noun}`;
  }
  return `${formattedPrice} ${unitWord}`;
}
function buildShopProductSlug(product) {
  const base = (product.name || "item").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
  const suffix = (product.id || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(-6);
  if (!base) return suffix || "item";
  return suffix ? `${base}-${suffix}` : base;
}

// api/_lib/supabaseApi.ts
var FALLBACK_ADMIN_EMAIL = "crosscraftedin@gmail.com";
var warnedMissingAdminEmailsEnv = false;
function getAdminEmails() {
  const raw = (process.env.ADMIN_EMAILS || "").trim();
  if (raw) {
    const parsed = raw.split(",").map((entry) => entry.trim().toLowerCase()).filter((entry) => entry.includes("@"));
    if (parsed.length > 0) {
      return parsed;
    }
  }
  if (!warnedMissingAdminEmailsEnv) {
    warnedMissingAdminEmailsEnv = true;
    console.warn(
      "[Admin Auth] ADMIN_EMAILS environment variable is not set; falling back to the default server admin email. Set ADMIN_EMAILS in your deployment environment variables."
    );
  }
  return [FALLBACK_ADMIN_EMAIL];
}
function getPrimaryAdminEmail() {
  return getAdminEmails()[0] || FALLBACK_ADMIN_EMAIL;
}
var MEDIA_BUCKET = "marketplace-media";
var DEFAULT_FALLBACK_IMAGE = "/src/assets/images/vendor_wedding_cake_1795190931172.webp";
var FIREBASE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
function loadFirebaseConfig() {
  const fallback = {
    projectId: (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "gen-lang-client-0613198330").trim()
  };
  try {
    const raw = fs.readFileSync(new URL("../../firebase-applet-config.json", import.meta.url), "utf8");
    const parsed = JSON.parse(raw);
    return {
      projectId: parsed.projectId || fallback.projectId
    };
  } catch {
    return fallback;
  }
}
var firebaseConfig = loadFirebaseConfig();
var cachedGoogleCerts = null;
async function fetchGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${resp.status}).`);
  }
  const certs = await resp.json();
  const cc = resp.headers.get("cache-control") || "";
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + ttlSec * 1e3
  };
  return certs;
}
function decodeBase64UrlJson(segment) {
  const jsonStr = Buffer.from(segment, "base64url").toString("utf8");
  return JSON.parse(jsonStr);
}
async function verifyFirebaseIdToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Firebase ID token.");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("Unsupported Firebase ID token header.");
  }
  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error("Unknown Firebase signing key.");
  }
  const verifier = crypto6.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigValid = verifier.verify(certPem, Buffer.from(sigB64, "base64url"));
  if (!sigValid) {
    throw new Error("Invalid Firebase ID token signature.");
  }
  const payload = decodeBase64UrlJson(payloadB64);
  const nowSec = Math.floor(Date.now() / 1e3);
  const expectedIssuer = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error("Firebase ID token audience mismatch.");
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error("Firebase ID token issuer mismatch.");
  }
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error("Firebase ID token missing subject.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Firebase ID token expired.");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    throw new Error("Firebase ID token issued-at time is invalid.");
  }
  if (payload.auth_time !== void 0 && (typeof payload.auth_time !== "number" || payload.auth_time > nowSec + 300)) {
    throw new Error("Firebase ID token auth_time is invalid.");
  }
  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : void 0,
    email_verified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : void 0,
    picture: typeof payload.picture === "string" ? payload.picture : void 0,
    firebase: payload.firebase
  };
}
var cachedSupabase = null;
var cachedSupabaseKeySignature = "";
function getSupabase() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) {
    throw new Error(
      "Supabase is not configured on the server yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Settings -> Secrets."
    );
  }
  const sig = `${url}:${serviceKey.length}`;
  if (!cachedSupabase || cachedSupabaseKeySignature !== sig) {
    cachedSupabase = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
    cachedSupabaseKeySignature = sig;
  }
  return cachedSupabase;
}
function getSupabaseOrNull() {
  try {
    return getSupabase();
  } catch {
    return null;
  }
}
async function userOwnsActiveBusinessVendor(uid) {
  const supabase = getSupabaseOrNull();
  if (!supabase) return false;
  const { data, error } = await supabase.from("vendors").select("id, plan_tier, status").eq("owner_id", uid).in("plan_tier", ["business", "pro"]).neq("status", "paused").limit(1);
  if (error) return false;
  return Array.isArray(data) && data.length > 0;
}
function splitPath(pathname) {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/") return [];
  return clean.replace(/^\/+/, "").split("/");
}
function matchRoute(patternSegments, requestSegments) {
  if (patternSegments.length !== requestSegments.length) return null;
  const params = {};
  for (let i = 0; i < patternSegments.length; i++) {
    const pat = patternSegments[i];
    const seg = requestSegments[i];
    if (pat.startsWith(":")) {
      try {
        params[pat.slice(1)] = decodeURIComponent(seg);
      } catch {
        params[pat.slice(1)] = seg;
      }
    } else if (pat !== seg) {
      return null;
    }
  }
  return params;
}
function wrapNodeResponse(res) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res;
  }
  let statusCode = res.statusCode || 200;
  const wrapped = {
    get headersSent() {
      return res.headersSent;
    },
    status(code) {
      statusCode = code;
      res.statusCode = code;
      return wrapped;
    },
    setHeader(name, value) {
      if (!res.headersSent) {
        res.setHeader(name, value);
      }
    },
    json(payload) {
      if (!res.headersSent) {
        res.statusCode = statusCode;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify(payload));
      }
      return wrapped;
    }
  };
  return wrapped;
}
function createMicroRouter() {
  const routes = [];
  const register = (method, path2, handlers) => {
    routes.push({
      method: method.toUpperCase(),
      segments: splitPath(path2),
      handlers
    });
  };
  const handle = async (req, res) => {
    const method = (req.method || "GET").toUpperCase();
    const parsedUrl = new URL(req.url || "/", "http://localhost");
    const reqSegments = splitPath(parsedUrl.pathname);
    if (!req.query || typeof req.query !== "object") {
      const q = {};
      parsedUrl.searchParams.forEach((v, k) => {
        q[k] = v;
      });
      req.query = q;
    }
    if (!req.params || typeof req.params !== "object") {
      req.params = {};
    }
    for (const route of routes) {
      if (route.method !== method) continue;
      const params = matchRoute(route.segments, reqSegments);
      if (!params) continue;
      req.params = params;
      let idx = 0;
      const runNext = async () => {
        if (res.headersSent || idx >= route.handlers.length) return;
        const fn = route.handlers[idx++];
        await fn(req, res, runNext);
      };
      await runNext();
      return;
    }
    if (!res.headersSent) {
      res.status(404).json({ error: `API route not found: ${method} ${parsedUrl.pathname}` });
    }
  };
  const callable = ((rawReq, rawRes, _next) => {
    const parsedUrl = new URL(rawReq.url || "/", "http://localhost");
    const query = rawReq.query && typeof rawReq.query === "object" ? { ...rawReq.query } : {};
    parsedUrl.searchParams.forEach((v, k) => {
      if (!(k in query)) query[k] = v;
    });
    const apiReq = {
      method: rawReq.method || "GET",
      url: rawReq.url || "/",
      headers: rawReq.headers || {},
      params: rawReq.params || {},
      query,
      body: rawReq.body ?? {},
      rawBody: rawReq.rawBody,
      ip: rawReq.ip || rawReq.socket?.remoteAddress || "unknown"
    };
    const apiRes = wrapNodeResponse(rawRes);
    handle(apiReq, apiRes).catch((err) => {
      console.error("[Supabase API Unhandled Error]:", err);
      if (!apiRes.headersSent) {
        apiRes.status(500).json({
          error: "Internal server error."
        });
      }
    });
  });
  callable.get = (path2, ...handlers) => register("GET", path2, handlers);
  callable.post = (path2, ...handlers) => register("POST", path2, handlers);
  callable.put = (path2, ...handlers) => register("PUT", path2, handlers);
  callable.patch = (path2, ...handlers) => register("PATCH", path2, handlers);
  callable.delete = (path2, ...handlers) => register("DELETE", path2, handlers);
  callable.handle = handle;
  return callable;
}
function isRootAdmin(user) {
  if (user?.email_verified !== true || typeof user.email !== "string") {
    return false;
  }
  const normalized = user.email.trim().toLowerCase();
  return getAdminEmails().includes(normalized);
}
function isAuthenticatedAccount(user) {
  const provider = typeof user.firebase?.sign_in_provider === "string" ? user.firebase.sign_in_provider : "";
  return user.email_verified === true || provider === "password";
}
async function requireAuth(req, res, next) {
  const rawHeader = req.headers.authorization;
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Missing authentication token." });
  }
  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (!isAuthenticatedAccount(decoded)) {
      return res.status(403).json({ error: "Verified account required." });
    }
    req.user = decoded;
    return await next();
  } catch (err) {
    console.error("[Auth verifyFirebaseIdToken failed]:", err instanceof Error ? err.message : err);
    return res.status(401).json({ error: "Invalid or expired session. Please sign in again." });
  }
}
async function requireAdmin(req, res, next) {
  return requireAuth(req, res, async () => {
    if (!isRootAdmin(req.user)) {
      return res.status(403).json({ error: "Admin privileges required." });
    }
    return await next();
  });
}
function sanitizeId3(raw, fallbackPrefix = "id") {
  const str = typeof raw === "string" ? raw : "";
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 120);
  return cleaned.length >= 2 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}
function sanitizeSlug2(raw) {
  const str = typeof raw === "string" ? raw : "";
  const cleaned = str.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96);
  return cleaned.length >= 2 ? cleaned : `vendor-${Date.now()}`;
}
function sanitizeBioHandle(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return cleaned.length >= 2 ? cleaned : null;
}
async function ensureUniqueVendorSlug(supabase, desiredRaw, excludeVendorId) {
  const base = sanitizeSlug2(desiredRaw).slice(0, 84);
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = attempt === 0 ? base : attempt < 6 ? `${base}-${attempt + 1}` : `${base}-${crypto6.randomBytes(2).toString("hex")}`;
    const { data } = await supabase.from("vendors").select("id").eq("slug", candidate).maybeSingle();
    if (!data || excludeVendorId && data.id === excludeVendorId) {
      return candidate;
    }
  }
  return `${base}-${Date.now().toString().slice(-6)}`;
}
var FREE_PLAN_MAX_PRODUCTS = 10;
var LEGACY_LEGAL_CONSENT_VERSION = "2026-12-01";
var LEGAL_CONSENT_VERSION = "2026-12-05";
var BLOCKED_CONTENT_PATTERNS = [
  /<\s*script/i,
  /javascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
  /\b(porn|xxx|escort|betting\s+app|casino\s+bonus|telegram\s+drugs)\b/i
];
function stripHtmlAndControl2(raw) {
  return raw.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
}
function assertCleanUserText(raw, fieldLabel) {
  if (typeof raw !== "string" || !raw.trim()) return;
  for (const pattern of BLOCKED_CONTENT_PATTERNS) {
    if (pattern.test(raw)) {
      throw createHttpError(
        400,
        `${fieldLabel} contains disallowed markup or restricted content. Please use plain text.`
      );
    }
  }
}
function clampStr2(raw, min, max, fallback) {
  const cleaned = typeof raw === "string" ? stripHtmlAndControl2(raw).slice(0, max) : "";
  return cleaned.length >= min ? cleaned : fallback;
}
function validateAndNormalizePhone(raw, countryRaw) {
  const cleaned = typeof raw === "string" ? raw.trim() : "";
  let digits = cleaned.replace(/\D/g, "");
  if (!digits) {
    throw createHttpError(400, "Please enter a valid WhatsApp number.");
  }
  if (digits.startsWith("00") && digits.length > 10) {
    digits = digits.slice(2);
  }
  const country = typeof countryRaw === "string" ? countryRaw.trim().toLowerCase() : "india";
  const isIndia = !country || country === "india";
  if (isIndia) {
    if (digits.startsWith("0") && digits.length === 11) {
      digits = digits.slice(1);
    } else if (digits.startsWith("910") && digits.length === 13) {
      digits = `91${digits.slice(3)}`;
    }
    if (digits.length === 10) {
      digits = `91${digits}`;
    }
    if (!/^91[6-9]\d{9}$/.test(digits)) {
      throw createHttpError(
        400,
        "Enter a valid 10-digit Indian WhatsApp number starting with 6, 7, 8, or 9."
      );
    }
    const local10 = digits.slice(2);
    if (/^(\d)\1{9}$/.test(local10) || local10 === "9876543210" || local10 === "9820001122") {
      throw createHttpError(400, "Please enter your real WhatsApp number so customers can reach you.");
    }
    return digits;
  }
  digits = digits.replace(/^0+/, "");
  if (digits.length < 8 || digits.length > 15 || /^(\d)\1{7,}$/.test(digits)) {
    throw createHttpError(400, "Enter a valid WhatsApp number with country code (8\u201315 digits).");
  }
  return digits;
}
function sanitizeDigits(raw) {
  const digits = typeof raw === "string" ? raw.replace(/\D/g, "").slice(0, 18) : "";
  return digits.length >= 7 ? digits : "919820001122";
}
function sanitizeSafeHttpUrl(raw) {
  if (typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  if (!trimmed) return void 0;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
  }
  return void 0;
}
function formatDateLabel(ts) {
  if (typeof ts !== "string" || !ts) {
    return (/* @__PURE__ */ new Date()).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}
function createHttpError(status, message) {
  return Object.assign(new Error(message), { status });
}
function countInlineDataUrls(payload) {
  let count = 0;
  const check = (val) => {
    if (typeof val === "string" && val.trim().startsWith("data:")) count += 1;
  };
  check(payload.image);
  check(payload.logo);
  if (Array.isArray(payload.gallery)) {
    for (const g of payload.gallery) check(g);
  }
  if (Array.isArray(payload.products)) {
    for (const p of payload.products) {
      if (p && typeof p === "object") check(p.image);
    }
  }
  return count;
}
async function enforceImageUploadRateLimit(supabase, uid, clientIp, uploadCount) {
  if (uploadCount <= 0) return;
  if (uploadCount > 15) {
    throw createHttpError(400, "You can upload at most 15 images per save. Please save in smaller batches.");
  }
  const userRl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey("vendor-img-upload-user", uid),
    60 * 60,
    40
  );
  if (!userRl.allowed) {
    throw createHttpError(
      429,
      `Hourly image upload limit reached. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`
    );
  }
  const ipRl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey("vendor-img-upload-ip", clientIp),
    60 * 60,
    60
  );
  if (!ipRl.allowed) {
    throw createHttpError(
      429,
      `Too many image uploads from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
    );
  }
}
async function uploadDataUrlIfNeeded(supabase, value, folder) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!trimmed.startsWith("data:")) {
    const safeUrl = sanitizeSafeHttpUrl(trimmed);
    if (!safeUrl) {
      throw createHttpError(400, "Invalid image URL. Please upload a JPEG, PNG, or WebP photo.");
    }
    return safeUrl.slice(0, 2e3);
  }
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw createHttpError(400, "Invalid image format. Only JPEG, PNG, and WebP images are allowed.");
  }
  const mime = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > 2 * 1024 * 1024) {
    throw createHttpError(400, "Uploaded image exceeds the 2 MB maximum size.");
  }
  const isValidJpeg = buffer.byteLength >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const isValidPng = buffer.byteLength >= 8 && buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  const isValidWebp = buffer.byteLength >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  const matchesMime = mime === "image/jpeg" && isValidJpeg || mime === "image/png" && isValidPng || mime === "image/webp" && isValidWebp;
  if (!matchesMime) {
    throw createHttpError(
      400,
      "Invalid image file content. Only genuine JPEG, PNG, and WebP images are allowed."
    );
  }
  const hash = crypto6.createHash("sha256").update(buffer).digest("hex").slice(0, 24);
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").slice(0, 60) || "uploads";
  const objectPath = `${safeFolder}/${hash}.${ext}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(objectPath, buffer, {
    contentType: mime,
    cacheControl: "31536000",
    upsert: true
  });
  if (error) {
    console.error("[uploadDataUrlIfNeeded] Storage upload failed:", error.message);
    throw createHttpError(502, "Could not upload image to storage. Please try again.");
  }
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw createHttpError(502, "Could not resolve uploaded image URL. Please try again.");
  }
  return data.publicUrl;
}
async function normalizeProductsForStorage(supabase, vendorId, rawProducts, maxProducts = 300, opts) {
  if (!Array.isArray(rawProducts)) return [];
  const validUnits = /* @__PURE__ */ new Set(["kg", "g", "pcs", "box", "dozen", "pax", "custom"]);
  const validPresets = /* @__PURE__ */ new Set(["veg", "non-veg", "party"]);
  const existingById = /* @__PURE__ */ new Map();
  if (Array.isArray(opts?.existingProducts)) {
    for (const item of opts.existingProducts) {
      if (item && typeof item === "object") {
        const rec = item;
        if (typeof rec.id === "string" && rec.id.trim()) {
          existingById.set(rec.id.trim(), rec);
        }
      }
    }
  }
  const bounded = rawProducts.slice(0, maxProducts);
  return Promise.all(
    bounded.map(async (item, idx) => {
      const p = item && typeof item === "object" ? item : {};
      const imageUrl = await uploadDataUrlIfNeeded(
        supabase,
        p.image || DEFAULT_FALLBACK_IMAGE,
        `vendors/${sanitizeId3(vendorId)}/products`
      );
      const dietaryTags = Array.isArray(p.dietaryTags) ? p.dietaryTags.map((t) => typeof t === "string" ? t.trim().slice(0, 32) : "").filter(Boolean).slice(0, 8) : [];
      const builderPresets = Array.isArray(p.builderPresets) ? Array.from(
        new Set(
          p.builderPresets.filter(
            (pr) => typeof pr === "string" && validPresets.has(pr)
          )
        )
      ).slice(0, 3) : [];
      const rawVariants = Array.isArray(p.variants) ? p.variants : [];
      const variants = rawVariants.slice(0, 12).map((v, vIdx) => {
        const vo = v && typeof v === "object" ? v : {};
        const label = typeof vo.label === "string" ? vo.label.trim().slice(0, 32) : "";
        const priceUsd = Math.max(0, Math.min(1e5, Number(vo.priceUsd) || 0));
        if (!label || priceUsd <= 0) return null;
        const serves = typeof vo.serves === "string" && vo.serves.trim() ? vo.serves.trim().slice(0, 40) : void 0;
        return {
          id: sanitizeId3(vo.id || `var-${vIdx + 1}`, "var"),
          label,
          priceUsd,
          ...serves ? { serves } : {}
        };
      }).filter((v) => Boolean(v));
      const out = {
        id: sanitizeId3(p.id || `prod-${idx + 1}`, "prod"),
        name: clampStr2(p.name, 1, 100, "Signature Package"),
        serves: clampStr2(p.serves || "Custom", 1, 60, "Custom"),
        priceUsd: Math.max(0, Math.min(1e5, Number(p.priceUsd) || 0)),
        description: clampStr2(p.description || p.name, 1, 400, "Custom package"),
        image: imageUrl && imageUrl !== "/src/assets/images/cat-bakers.png" ? imageUrl : DEFAULT_FALLBACK_IMAGE
      };
      if (typeof p.unitQuantity === "string" && p.unitQuantity.trim()) {
        out.unitQuantity = p.unitQuantity.trim().slice(0, 16);
      }
      if (typeof p.unitType === "string" && validUnits.has(p.unitType)) {
        out.unitType = p.unitType;
      }
      if (p.foodType === "veg" || p.foodType === "non-veg") {
        out.foodType = p.foodType;
      }
      if (dietaryTags.length > 0) {
        out.dietaryTags = dietaryTags;
      }
      if (typeof p.builderSection === "string" && p.builderSection.trim()) {
        out.builderSection = p.builderSection.trim().slice(0, 60);
      }
      if (builderPresets.length > 0) {
        out.builderPresets = builderPresets;
      }
      if (variants.length > 0) {
        out.variants = variants;
      }
      if (typeof p.tag === "string" && p.tag.trim()) {
        out.tag = p.tag.trim().slice(0, 40);
      }
      if (p.inStock === false) {
        out.inStock = false;
      }
      if (typeof p.menuSection === "string" && p.menuSection.trim()) {
        out.menuSection = p.menuSection.trim().slice(0, 50);
      }
      if (typeof p.advanceHours === "number" && Number.isFinite(p.advanceHours) && p.advanceHours > 0) {
        out.advanceHours = Math.min(336, Math.round(p.advanceHours));
      }
      if (p.isPackage === true) {
        out.isPackage = true;
      }
      if (Array.isArray(p.includedItems)) {
        const cleanedIncluded = p.includedItems.filter((item2) => typeof item2 === "string" && item2.trim().length > 0).map((item2) => item2.trim().slice(0, 80)).slice(0, 40);
        if (cleanedIncluded.length > 0) {
          out.includedItems = cleanedIncluded;
        }
      }
      if (typeof p.minOrderQty === "number" && Number.isFinite(p.minOrderQty) && p.minOrderQty > 0) {
        out.minOrderQty = Math.min(5e3, Math.round(p.minOrderQty));
      }
      if (Array.isArray(p.colorOptions)) {
        const seenColors = /* @__PURE__ */ new Set();
        const cleanedColors = [];
        for (const c of p.colorOptions) {
          if (typeof c !== "string") continue;
          const clean = c.trim().slice(0, 36);
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seenColors.has(key)) continue;
          seenColors.add(key);
          cleanedColors.push(clean);
          if (cleanedColors.length >= 24) break;
        }
        if (cleanedColors.length > 0) {
          out.colorOptions = cleanedColors;
        }
      }
      if (p.disableColorSelector === true) {
        out.disableColorSelector = true;
      }
      if (typeof p.showInShop === "boolean") {
        out.showInShop = p.showInShop;
      }
      if (isValidShopItemType(p.itemType)) {
        out.itemType = p.itemType;
      }
      const prodId = String(out.id || "");
      const existingProd = existingById.get(prodId);
      if (opts?.allowAdminShopFields === true) {
        if (p.adminHiddenFromShop === true) {
          out.adminHiddenFromShop = true;
          if (typeof p.adminHiddenReason === "string" && p.adminHiddenReason.trim()) {
            out.adminHiddenReason = stripHtmlAndControl2(p.adminHiddenReason).slice(0, 200);
          }
        }
        if (p.adminFeaturedInShop === true) {
          out.adminFeaturedInShop = true;
        }
      } else if (existingProd) {
        if (existingProd.adminHiddenFromShop === true) {
          out.adminHiddenFromShop = true;
          if (typeof existingProd.adminHiddenReason === "string" && existingProd.adminHiddenReason.trim()) {
            out.adminHiddenReason = stripHtmlAndControl2(existingProd.adminHiddenReason).slice(0, 200);
          }
        }
        if (existingProd.adminFeaturedInShop === true) {
          out.adminFeaturedInShop = true;
        }
      }
      return out;
    })
  );
}
var GBP_MAPS_LINK_ID = "__gbp_maps__";
var GBP_REVIEW_LINK_ID = "__gbp_review__";
var ORDERING_CONFIG_LINK_ID = "__fmb_ordering_config__";
var EXTRA_CATEGORIES_LINK_ID = "__fmb_extra_categories__";
var LEGAL_CONSENT_LINK_ID = "__fmb_legal_consent__";
function sanitizeExtraCategories(raw, primaryCategory) {
  if (!Array.isArray(raw)) return void 0;
  const primaryLower = (primaryCategory || "").trim().toLowerCase();
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === primaryLower || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 15) break;
  }
  return out.length > 0 ? out : void 0;
}
function sanitizeOrderingConfig(raw, opts) {
  if (!raw || typeof raw !== "object") return void 0;
  const o = raw;
  const allowPaid = opts?.allowPaidOrderingFeatures !== false;
  const rawUpi = typeof o.upiId === "string" ? o.upiId.trim().replace(/\s+/g, "").slice(0, 80) : void 0;
  if (rawUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(rawUpi)) {
    throw createHttpError(400, "Please enter a valid UPI ID (for example: yourname@okaxis).");
  }
  const upiId = rawUpi || void 0;
  const upiPayeeName = typeof o.upiPayeeName === "string" && o.upiPayeeName.trim() ? stripHtmlAndControl2(o.upiPayeeName).slice(0, 60) : void 0;
  const paymentLinkUrl = sanitizeSafeHttpUrl(o.paymentLinkUrl);
  const timeSlots = Array.isArray(o.timeSlots) ? o.timeSlots.map((s) => typeof s === "string" ? stripHtmlAndControl2(s).slice(0, 40) : "").filter(Boolean).slice(0, 8) : void 0;
  const promoCodes = allowPaid && Array.isArray(o.promoCodes) ? o.promoCodes.slice(0, 12).map((item) => {
    if (!item || typeof item !== "object") return null;
    const p = item;
    const code = typeof p.code === "string" ? p.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 24) : "";
    if (!code) return null;
    const type = p.type === "flat" ? "flat" : "percent";
    const value = Math.max(0, Math.min(type === "percent" ? 80 : 1e4, Number(p.value) || 0));
    if (value <= 0) return null;
    const minOrderUsd = typeof p.minOrderUsd === "number" && p.minOrderUsd > 0 ? Math.min(1e4, Number(p.minOrderUsd)) : void 0;
    const expiresAt = typeof p.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt.trim()) ? p.expiresAt.trim() : void 0;
    return {
      code,
      type,
      value,
      ...minOrderUsd ? { minOrderUsd } : {},
      ...expiresAt ? { expiresAt } : {},
      active: p.active !== false
    };
  }).filter((x) => Boolean(x)) : void 0;
  let resolvedFssai;
  let resolvedPhoneVerified;
  if (opts?.allowAdminVerificationFields) {
    if (typeof o.fssaiNumber === "string" && o.fssaiNumber.trim()) {
      const cleanedFssai = o.fssaiNumber.replace(/[\s-]+/g, "");
      if (!/^\d{14}$/.test(cleanedFssai)) {
        throw createHttpError(400, "FSSAI license number must be exactly 14 digits.");
      }
      resolvedFssai = cleanedFssai;
    } else if (o.fssaiNumber === "") {
      resolvedFssai = void 0;
    } else {
      resolvedFssai = opts.existing?.fssaiNumber;
    }
    resolvedPhoneVerified = o.phoneVerified !== void 0 ? o.phoneVerified === true : opts.existing?.phoneVerified;
  } else if (opts && opts.allowAdminVerificationFields === false) {
    resolvedFssai = opts.existing?.fssaiNumber;
    resolvedPhoneVerified = opts.resetPhoneVerified ? false : opts.existing?.phoneVerified;
  } else {
    if (typeof o.fssaiNumber === "string") {
      const cleanedFssai = o.fssaiNumber.replace(/[\s-]+/g, "");
      if (/^\d{14}$/.test(cleanedFssai)) {
        resolvedFssai = cleanedFssai;
      }
    }
    if (o.phoneVerified === true) {
      resolvedPhoneVerified = true;
    }
  }
  return {
    enabled: o.enabled !== false,
    acceptingOrders: o.acceptingOrders !== false,
    pickupEnabled: o.pickupEnabled !== false,
    deliveryEnabled: o.deliveryEnabled !== false,
    ...typeof o.deliveryFeeUsd === "number" && o.deliveryFeeUsd >= 0 ? { deliveryFeeUsd: Math.min(500, Number(o.deliveryFeeUsd)) } : {},
    ...typeof o.freeDeliveryAboveUsd === "number" && o.freeDeliveryAboveUsd > 0 ? { freeDeliveryAboveUsd: Math.min(5e3, Number(o.freeDeliveryAboveUsd)) } : {},
    ...typeof o.minAdvanceHours === "number" && o.minAdvanceHours >= 0 ? { minAdvanceHours: Math.min(336, Math.round(o.minAdvanceHours)) } : {},
    ...allowPaid && typeof o.maxOrdersPerDay === "number" && o.maxOrdersPerDay >= 1 ? { maxOrdersPerDay: Math.min(500, Math.round(o.maxOrdersPerDay)) } : {},
    ...allowPaid && Array.isArray(o.blockedDates) ? (() => {
      const validDates = Array.from(
        new Set(
          o.blockedDates.filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())).map((d) => d.trim())
        )
      ).sort().slice(0, 60);
      return validDates.length > 0 ? { blockedDates: validDates } : {};
    })() : {},
    ...allowPaid && o.advancePaymentEnabled === true ? { advancePaymentEnabled: true } : {},
    ...allowPaid && typeof o.advancePercent === "number" && o.advancePercent >= 10 && o.advancePercent <= 90 ? { advancePercent: Math.round(o.advancePercent) } : {},
    ...o.festivalPreorderOpen === true ? { festivalPreorderOpen: true } : {},
    ...o.festivalName === "Christmas" || o.festivalName === "Diwali" || o.festivalName === "Valentine's" ? { festivalName: o.festivalName } : {},
    ...resolvedFssai ? { fssaiNumber: resolvedFssai } : {},
    ...resolvedPhoneVerified === true ? { phoneVerified: true } : {},
    ...timeSlots && timeSlots.length > 0 ? { timeSlots } : {},
    ...upiId ? { upiId } : {},
    ...upiPayeeName ? { upiPayeeName } : {},
    ...paymentLinkUrl ? { paymentLinkUrl: paymentLinkUrl.slice(0, 350) } : {},
    codEnabled: o.codEnabled !== false,
    ...promoCodes && promoCodes.length > 0 ? { promoCodes } : {},
    ...o.billingCycle === "annual" || o.billingCycle === "monthly" ? { billingCycle: o.billingCycle } : {},
    ...typeof o.startingPriceUnit === "string" && o.startingPriceUnit.trim() ? { startingPriceUnit: stripHtmlAndControl2(o.startingPriceUnit).slice(0, 32) } : {},
    ...typeof o.startingPriceLabel === "string" && o.startingPriceLabel.trim() ? { startingPriceLabel: stripHtmlAndControl2(o.startingPriceLabel).slice(0, 40) } : {},
    ...o.customStartingPrice === true ? { customStartingPrice: true } : {},
    ...typeof o.secondaryStartingPriceUsd === "number" && o.secondaryStartingPriceUsd > 0 ? { secondaryStartingPriceUsd: Math.min(1e5, Number(o.secondaryStartingPriceUsd)) } : {},
    ...typeof o.secondaryStartingPriceUnit === "string" && o.secondaryStartingPriceUnit.trim() ? { secondaryStartingPriceUnit: stripHtmlAndControl2(o.secondaryStartingPriceUnit).slice(0, 32) } : {},
    ...typeof o.secondaryStartingPriceLabel === "string" && o.secondaryStartingPriceLabel.trim() ? { secondaryStartingPriceLabel: stripHtmlAndControl2(o.secondaryStartingPriceLabel).slice(0, 40) } : {},
    leadModeEnabled: o.leadModeEnabled !== false,
    ...isValidVendorShopVisibility(o.shopVisibility) ? { shopVisibility: o.shopVisibility } : opts?.existing?.shopVisibility ? { shopVisibility: opts.existing.shopVisibility } : {}
  };
}
function extractGbpAndCustomLinks(raw) {
  if (!Array.isArray(raw)) return {};
  let googleMapsUrl;
  let googleReviewUrl;
  let orderingConfig;
  let extraCategories;
  let legalConsent;
  const regular = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const id = typeof obj.id === "string" ? obj.id : "";
    const url = typeof obj.url === "string" ? obj.url.trim() : "";
    if (id === GBP_MAPS_LINK_ID) {
      if (url) googleMapsUrl = url;
      continue;
    }
    if (id === GBP_REVIEW_LINK_ID) {
      if (url) googleReviewUrl = url;
      continue;
    }
    if (id === ORDERING_CONFIG_LINK_ID) {
      orderingConfig = sanitizeOrderingConfig(obj.config);
      continue;
    }
    if (id === EXTRA_CATEGORIES_LINK_ID) {
      extraCategories = sanitizeExtraCategories(obj.categories);
      continue;
    }
    if (id === LEGAL_CONSENT_LINK_ID) {
      if (obj.consent && typeof obj.consent === "object") {
        const c = obj.consent;
        if (typeof c.acceptedAt === "string" && typeof c.acceptedByUid === "string") {
          legalConsent = {
            acceptedAt: c.acceptedAt,
            acceptedByUid: c.acceptedByUid,
            termsVersion: typeof c.termsVersion === "string" ? c.termsVersion : LEGACY_LEGAL_CONSENT_VERSION,
            privacyVersion: typeof c.privacyVersion === "string" ? c.privacyVersion : LEGACY_LEGAL_CONSENT_VERSION,
            ...typeof c.leadTermsAcceptedAt === "string" ? { leadTermsAcceptedAt: c.leadTermsAcceptedAt } : {},
            ...typeof c.leadTermsVersion === "string" ? { leadTermsVersion: c.leadTermsVersion } : {}
          };
        }
      }
      continue;
    }
    if (url && typeof obj.title === "string" && obj.title.trim()) {
      regular.push({
        id: id || `link-${regular.length + 1}`,
        title: obj.title.trim(),
        url,
        ...typeof obj.badge === "string" && obj.badge.trim() ? { badge: obj.badge.trim() } : {}
      });
    }
  }
  return {
    customLinks: regular.length > 0 ? regular : void 0,
    googleMapsUrl,
    googleReviewUrl,
    orderingConfig,
    extraCategories,
    legalConsent
  };
}
function buildStoredCustomLinks(existingRaw, nextCustomLinks, nextGoogleMapsUrl, nextGoogleReviewUrl, nextOrderingConfig, nextExtraCategories, primaryCategory, allowAdminVerificationFields = false, allowPaidOrderingFeatures = true, newLegalConsent, resetPhoneVerified = false) {
  const existing = extractGbpAndCustomLinks(existingRaw);
  const regularSource = Array.isArray(nextCustomLinks) ? nextCustomLinks : existing.customLinks || [];
  const regular = [];
  for (let idx = 0; idx < Math.min(8, regularSource.length); idx += 1) {
    const item = regularSource[idx];
    const l = item && typeof item === "object" ? item : {};
    const id = sanitizeId3(l.id || `link-${idx + 1}`, "link");
    if (id === GBP_MAPS_LINK_ID || id === GBP_REVIEW_LINK_ID || id === ORDERING_CONFIG_LINK_ID || id === EXTRA_CATEGORIES_LINK_ID || id === LEGAL_CONSENT_LINK_ID) {
      continue;
    }
    const safeUrl = sanitizeSafeHttpUrl(l.url);
    const title = typeof l.title === "string" ? stripHtmlAndControl2(l.title).slice(0, 60) : "";
    if (!safeUrl || !title) continue;
    regular.push({
      id,
      title,
      url: safeUrl.slice(0, 300),
      ...typeof l.badge === "string" && l.badge.trim() ? { badge: stripHtmlAndControl2(l.badge).slice(0, 24) } : {}
    });
  }
  const resolvedMaps = nextGoogleMapsUrl !== void 0 ? sanitizeSafeHttpUrl(nextGoogleMapsUrl) : existing.googleMapsUrl;
  const resolvedReview = nextGoogleReviewUrl !== void 0 ? sanitizeSafeHttpUrl(nextGoogleReviewUrl) : existing.googleReviewUrl;
  const resolvedOrdering = nextOrderingConfig !== void 0 ? sanitizeOrderingConfig(nextOrderingConfig, {
    allowAdminVerificationFields,
    allowPaidOrderingFeatures,
    existing: existing.orderingConfig,
    resetPhoneVerified
  }) : resetPhoneVerified && existing.orderingConfig ? sanitizeOrderingConfig(existing.orderingConfig, {
    allowAdminVerificationFields,
    allowPaidOrderingFeatures,
    existing: existing.orderingConfig,
    resetPhoneVerified: true
  }) : existing.orderingConfig;
  const resolvedExtraCategories = nextExtraCategories !== void 0 ? sanitizeExtraCategories(nextExtraCategories, primaryCategory) : sanitizeExtraCategories(existing.extraCategories, primaryCategory);
  const resolvedLegalConsent = newLegalConsent ?? existing.legalConsent;
  if (resolvedMaps) {
    regular.push({
      id: GBP_MAPS_LINK_ID,
      title: "Google Maps",
      url: resolvedMaps.slice(0, 400)
    });
  }
  if (resolvedReview) {
    regular.push({
      id: GBP_REVIEW_LINK_ID,
      title: "Google Reviews",
      url: resolvedReview.slice(0, 400)
    });
  }
  if (resolvedOrdering) {
    regular.push({
      id: ORDERING_CONFIG_LINK_ID,
      title: "Ordering Config",
      url: "",
      config: resolvedOrdering
    });
  }
  if (resolvedExtraCategories && resolvedExtraCategories.length > 0) {
    regular.push({
      id: EXTRA_CATEGORIES_LINK_ID,
      title: "Extra Categories",
      url: "",
      categories: resolvedExtraCategories
    });
  }
  if (resolvedLegalConsent) {
    regular.push({
      id: LEGAL_CONSENT_LINK_ID,
      title: "Legal Consent",
      url: "",
      consent: resolvedLegalConsent
    });
  }
  return regular;
}
function rowToVendor(row, opts = {}) {
  const { customLinks, googleMapsUrl, googleReviewUrl, orderingConfig, extraCategories, legalConsent } = extractGbpAndCustomLinks(row.custom_links);
  const primaryCategory = typeof row.category === "string" ? row.category : "Bakers & Cakes";
  const cleanedExtraCategories = sanitizeExtraCategories(extraCategories, primaryCategory);
  return {
    id: String(row.id || ""),
    ownerId: typeof row.owner_id === "string" ? row.owner_id : void 0,
    status: row.status === "paused" || row.status === "pending_review" ? row.status : "active",
    slug: typeof row.slug === "string" ? row.slug : sanitizeSlug2(row.id),
    name: typeof row.name === "string" ? row.name : "Vendor",
    ...opts.includeLegalConsent && legalConsent?.leadTermsAcceptedAt ? {
      leadTermsAcceptedAt: legalConsent.leadTermsAcceptedAt,
      leadTermsVersion: legalConsent.leadTermsVersion || legalConsent.termsVersion
    } : {},
    marketplace: row.marketplace === "party" ? "party" : "food",
    category: primaryCategory,
    ...cleanedExtraCategories && cleanedExtraCategories.length > 0 ? { extraCategories: cleanedExtraCategories } : {},
    country: typeof row.country === "string" ? row.country : "India",
    state: typeof row.state === "string" ? row.state : "Maharashtra",
    city: typeof row.city === "string" ? row.city : "Mumbai",
    area: typeof row.area === "string" ? row.area : "City Center",
    lat: typeof row.lat === "number" ? row.lat : 19.076,
    lng: typeof row.lng === "number" ? row.lng : 72.8777,
    whatsappNumber: typeof row.whatsapp_number === "string" ? row.whatsapp_number : "919820001122",
    planTier: row.plan_tier === "pro" || row.plan_tier === "business" ? "business" : "free",
    monthlyAutoPay: Boolean(row.monthly_auto_pay),
    priceTier: typeof row.price_tier === "string" ? row.price_tier : "$$",
    startingPriceUsd: typeof row.starting_price_usd === "number" ? row.starting_price_usd : 50,
    rating: (typeof row.review_count === "number" ? row.review_count : 0) > 0 && typeof row.rating === "number" ? row.rating : 0,
    reviewCount: typeof row.review_count === "number" ? row.review_count : 0,
    responseTime: typeof row.response_time === "string" ? row.response_time : "Replies within 15 mins on WhatsApp",
    verified: Boolean(row.verified),
    tagline: typeof row.tagline === "string" ? row.tagline : "",
    description: typeof row.description === "string" ? row.description : "",
    promoBanner: typeof row.promo_banner === "string" && row.promo_banner.trim() ? row.promo_banner : void 0,
    christmasSpecial: Boolean(row.christmas_special),
    christmasOffer: typeof row.christmas_offer === "string" && row.christmas_offer.trim() ? row.christmas_offer : void 0,
    bioHandle: typeof row.bio_handle === "string" && row.bio_handle.trim().length >= 2 ? row.bio_handle : void 0,
    bioTheme: row.bio_theme === "saffron" || row.bio_theme === "midnight" || row.bio_theme === "party" || row.bio_theme === "cream" ? row.bio_theme : void 0,
    instagramHandle: typeof row.instagram_handle === "string" && row.instagram_handle.trim() ? row.instagram_handle : void 0,
    googleMapsUrl,
    googleReviewUrl,
    customLinks,
    ...orderingConfig ? { orderingConfig } : {},
    shopVisibility: orderingConfig?.shopVisibility === "hide_all" ? "hide_all" : "selected_items",
    serviceAreas: Array.isArray(row.service_areas) ? row.service_areas : [],
    allStatesCoverage: Boolean(row.all_states_coverage),
    serviceStates: Array.isArray(row.service_states) ? row.service_states : void 0,
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    image: typeof row.image === "string" && row.image.trim() && row.image.trim() !== "/src/assets/images/cat-bakers.png" ? row.image : DEFAULT_FALLBACK_IMAGE,
    logo: typeof row.logo === "string" && row.logo.trim() ? row.logo : void 0,
    gallery: Array.isArray(row.gallery) ? row.gallery : void 0,
    products: Array.isArray(row.products) ? row.products : [],
    customBuilderEnabled: Boolean(row.custom_builder_enabled) && (row.plan_tier === "business" || row.plan_tier === "pro"),
    customBuilderMode: row.custom_builder_mode === "snackbox" || row.custom_builder_mode === "mealbox" || row.custom_builder_mode === "catering" ? row.custom_builder_mode : void 0,
    customBuilderMinQty: typeof row.custom_builder_min_qty === "number" && row.custom_builder_min_qty >= 1 ? row.custom_builder_min_qty : void 0,
    customBuilderPackagingUsd: typeof row.custom_builder_packaging_usd === "number" && row.custom_builder_packaging_usd >= 0 ? row.custom_builder_packaging_usd : void 0,
    claimStatus: row.claim_status === "pending" || row.claim_status === "claimed" ? row.claim_status : "none",
    claimedByToken: typeof row.claimed_by_token === "string" && row.claimed_by_token.trim() ? row.claimed_by_token : void 0,
    seoTitle: typeof row.seo_title === "string" && row.seo_title.trim() ? row.seo_title : void 0,
    seoDescription: typeof row.seo_description === "string" && row.seo_description.trim() ? row.seo_description : void 0,
    seoKeywords: typeof row.seo_keywords === "string" && row.seo_keywords.trim() ? row.seo_keywords : void 0,
    reviews: [],
    isCloud: true
  };
}
function rowToBooking(row) {
  return {
    id: String(row.id || ""),
    reference: String(row.reference || row.id || ""),
    customerId: typeof row.customer_id === "string" ? row.customer_id : void 0,
    vendorOwnerId: typeof row.vendor_owner_id === "string" ? row.vendor_owner_id : void 0,
    vendorId: String(row.vendor_id || ""),
    vendorName: String(row.vendor_name || ""),
    vendorCity: String(row.vendor_city || ""),
    vendorCategory: String(row.vendor_category || ""),
    packageName: String(row.package_name || ""),
    estimatedUsd: typeof row.estimated_usd === "number" ? row.estimated_usd : 0,
    eventDate: String(row.event_date || ""),
    guests: typeof row.guests === "number" ? row.guests : 10,
    customerName: String(row.customer_name || ""),
    customerEmail: String(row.customer_email || ""),
    notes: String(row.notes || ""),
    createdAt: formatDateLabel(row.created_at),
    status: String(row.status || "Confirmed Enquiry")
  };
}
function rowToReview(row) {
  return {
    id: String(row.id || ""),
    authorId: typeof row.author_id === "string" ? row.author_id : void 0,
    author: String(row.author_name || "Verified Customer"),
    role: String(row.event_type || "Verified Booking"),
    date: formatDateLabel(row.created_at),
    rating: typeof row.rating === "number" ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: String(row.comment || ""),
    isCloud: true
  };
}
function rowToAdminReview(row) {
  return {
    id: String(row.id || ""),
    vendorId: String(row.vendor_id || ""),
    authorId: String(row.author_id || ""),
    authorName: String(row.author_name || "Customer"),
    eventType: String(row.event_type || "Booking"),
    rating: typeof row.rating === "number" ? Math.min(5, Math.max(1, row.rating)) : 5,
    comment: String(row.comment || ""),
    createdAt: formatDateLabel(row.created_at)
  };
}
function rowToEventRequest(row) {
  return {
    id: String(row.id || ""),
    customerId: String(row.customer_id || ""),
    customerName: String(row.customer_name || "Host"),
    occasion: String(row.occasion || "Celebration"),
    categories: Array.isArray(row.categories) ? row.categories : [],
    country: String(row.country || "India"),
    state: String(row.state || ""),
    city: String(row.city || ""),
    eventDate: String(row.event_date || ""),
    guests: typeof row.guests === "number" ? row.guests : 50,
    budgetUsd: typeof row.budget_usd === "number" ? row.budget_usd : 200,
    details: String(row.details || ""),
    status: row.status === "closed" ? "closed" : "open",
    createdAt: formatDateLabel(row.created_at)
  };
}
function rowToEventQuote(row) {
  return {
    id: String(row.id || ""),
    requestId: String(row.request_id || ""),
    requestCustomerId: String(row.request_customer_id || ""),
    vendorOwnerId: String(row.vendor_owner_id || ""),
    vendorId: String(row.vendor_id || ""),
    vendorName: String(row.vendor_name || "Vendor"),
    vendorSlug: String(row.vendor_slug || ""),
    vendorWhatsapp: String(row.vendor_whatsapp || ""),
    priceUsd: typeof row.price_usd === "number" ? row.price_usd : 50,
    message: String(row.message || ""),
    createdAt: formatDateLabel(row.created_at)
  };
}
function rowToChristmasDish(row) {
  return {
    id: String(row.id || ""),
    name: String(row.name || "Untitled Dish"),
    category: String(row.category || "christmas-specials"),
    foodType: row.food_type === "non-veg" ? "non-veg" : "veg",
    priceInrPerGuest: typeof row.price_inr_per_guest === "number" ? row.price_inr_per_guest : 99,
    portion: String(row.portion || "1 serving"),
    description: String(row.description || ""),
    image: typeof row.image === "string" && row.image.trim() ? row.image.trim() : void 0,
    popular: Boolean(row.popular),
    presets: Array.isArray(row.presets) ? row.presets : void 0,
    active: row.active !== false,
    sortOrder: typeof row.sort_order === "number" ? row.sort_order : void 0,
    isCloudSaved: true
  };
}
var CLAIM_EXPIRY_DAYS = 14;
var CLAIM_EXPIRY_MS = CLAIM_EXPIRY_DAYS * 24 * 60 * 60 * 1e3;
var EXPIRED_CLAIM_ERROR = "This claim link has expired. Ask FindMyBites for a new one.";
function isClaimExpired(row) {
  const raw = typeof row.expires_at === "string" ? row.expires_at.trim() : "";
  if (!raw) return false;
  const expiresMs = Date.parse(raw);
  return Number.isFinite(expiresMs) && expiresMs <= Date.now();
}
function rowToStoreClaim(row) {
  const rawExpires = typeof row.expires_at === "string" && row.expires_at ? row.expires_at : "";
  const expiresMs = rawExpires ? Date.parse(rawExpires) : NaN;
  const expiresAtIso = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : void 0;
  return {
    id: String(row.claim_id || ""),
    vendorId: String(row.vendor_id || ""),
    vendorSlug: String(row.vendor_slug || ""),
    vendorName: String(row.vendor_name || "Storefront"),
    phoneLast4: String(row.phone_last4 || "0000"),
    status: row.status === "claimed" || row.status === "revoked" ? row.status : "pending",
    createdBy: String(row.created_by || ""),
    claimedBy: typeof row.claimed_by === "string" ? row.claimed_by : void 0,
    createdAt: formatDateLabel(row.created_at),
    updatedAt: formatDateLabel(row.updated_at),
    expiresAt: expiresAtIso ? formatDateLabel(expiresAtIso) : void 0,
    expiresAtIso
  };
}
var PASSCODE_LOCK_DAYS = 30;
var PASSCODE_LOCK_MS = PASSCODE_LOCK_DAYS * 24 * 60 * 60 * 1e3;
function rowToAdminTransfer(row, claimRow) {
  const rawCreated = typeof row.created_at === "string" && row.created_at ? row.created_at : "";
  const createdMs = rawCreated ? Date.parse(rawCreated) : NaN;
  const createdAtIso = Number.isFinite(createdMs) ? new Date(createdMs).toISOString() : void 0;
  const rawUpdated = typeof row.updated_at === "string" && row.updated_at ? row.updated_at : "";
  const updatedMs = rawUpdated ? Date.parse(rawUpdated) : NaN;
  const updatedAtIso = Number.isFinite(updatedMs) ? new Date(updatedMs).toISOString() : void 0;
  const rawIssued = rawUpdated || rawCreated;
  const issuedMs = rawIssued ? Date.parse(rawIssued) : NaN;
  const issuedAtIso = Number.isFinite(issuedMs) ? new Date(issuedMs).toISOString() : void 0;
  const lockedUntilIso = Number.isFinite(issuedMs) ? new Date(issuedMs + PASSCODE_LOCK_MS).toISOString() : void 0;
  const rawExpires = claimRow && typeof claimRow.expires_at === "string" && claimRow.expires_at ? claimRow.expires_at : "";
  const expiresMs = rawExpires ? Date.parse(rawExpires) : NaN;
  const expiresAtIso = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : void 0;
  return {
    vendorId: String(row.vendor_id || ""),
    vendorName: String(row.vendor_name || "Storefront"),
    vendorSlug: String(row.vendor_slug || ""),
    targetPhone: String(row.target_phone || ""),
    passcode: String(row.passcode || ""),
    claimId: String(row.claim_id || ""),
    status: row.status === "claimed" || row.status === "revoked" ? row.status : "pending",
    createdBy: String(row.created_by || ""),
    createdAt: formatDateLabel(row.created_at),
    updatedAt: formatDateLabel(row.updated_at),
    createdAtIso,
    updatedAtIso,
    issuedAtIso,
    lockedUntilIso,
    expiresAt: expiresAtIso ? formatDateLabel(expiresAtIso) : void 0,
    expiresAtIso
  };
}
function handleApiError(res, err, fallback) {
  const rawMessage = err instanceof Error ? err.message : "";
  const explicitStatus = err && typeof err === "object" && "status" in err ? Number(err.status) : NaN;
  const hasExplicitClientStatus = Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus < 500;
  const status = Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus <= 599 ? explicitStatus : rawMessage.includes("not configured on the server") ? 503 : 500;
  console.error("[Supabase API Error]:", err);
  const safeMessage = hasExplicitClientStatus && rawMessage ? rawMessage : fallback;
  return res.status(status).json({ error: safeMessage });
}
var LEGACY_ADMIN_AUDIT_ROW_ID = "admin_audit_log";
var SAFE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var SAFE_UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,40}$/;
var adminAuditLegacyMigrated = false;
async function ensureAdminAuditLogMigrated(supabase) {
  if (adminAuditLegacyMigrated) return;
  try {
    const { count, error: countErr } = await supabase.from("admin_audit_logs").select("id", { count: "exact", head: true });
    if (countErr) {
      console.warn("[Admin Audit Log migration check warning]:", countErr.message);
      return;
    }
    if ((count ?? 0) > 0) {
      adminAuditLegacyMigrated = true;
      return;
    }
    const { data, error } = await supabase.from("site_settings").select("site_keywords").eq("id", LEGACY_ADMIN_AUDIT_ROW_ID).maybeSingle();
    adminAuditLegacyMigrated = true;
    if (error || !data || typeof data.site_keywords !== "string" || !data.site_keywords.trim()) {
      return;
    }
    const parsed = JSON.parse(data.site_keywords);
    if (!Array.isArray(parsed) || parsed.length === 0) return;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const rows = parsed.filter((item) => item && typeof item === "object" && typeof item.id === "string" && item.id).map((item) => ({
      id: String(item.id).slice(0, 120),
      created_at: typeof item.at === "string" && !Number.isNaN(Date.parse(item.at)) ? item.at : nowIso,
      actor_email: String(item.actorEmail || "admin").slice(0, 120),
      actor_uid: String(item.actorUid || "").slice(0, 80),
      action: String(item.action || "admin_action").slice(0, 60),
      target_type: String(item.targetType || "resource").slice(0, 40),
      target_id: String(item.targetId || "").slice(0, 120),
      target_label: item.targetLabel ? String(item.targetLabel).slice(0, 120) : "",
      details: item.details ? String(item.details).slice(0, 240) : ""
    }));
    if (rows.length > 0) {
      const { error: upsertErr } = await supabase.from("admin_audit_logs").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (upsertErr) {
        console.warn("[Admin Audit Log legacy import warning]:", upsertErr.message);
      }
    }
  } catch (err) {
    console.warn(
      "[Admin Audit Log legacy import warning]:",
      err instanceof Error ? err.message : err
    );
  }
}
async function readAdminAuditLog(supabase, pageRaw = 1, pageSizeRaw = 20) {
  await ensureAdminAuditLogMigrated(supabase);
  const page = Math.max(1, Math.floor(Number(pageRaw) || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(Number(pageSizeRaw) || 20)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, error, count } = await supabase.from("admin_audit_logs").select(
    "id, created_at, actor_email, actor_uid, action, target_type, target_id, target_label, details",
    { count: "exact" }
  ).order("created_at", { ascending: false }).range(from, to);
  if (error) {
    if (error.code === "42501" || /permission denied/i.test(String(error.message || ""))) {
      console.warn(
        `[Admin Audit Log] Permission denied reading public.admin_audit_logs (${error.message}). Grant service_role access on public.admin_audit_logs in Supabase SQL Editor.`
      );
      return {
        entries: [],
        total: 0,
        page,
        pageSize,
        hasMore: false
      };
    }
    throw new Error(`Failed to read admin audit log: ${error.message}`);
  }
  const entries = (data || []).map((row) => {
    const r = row;
    const targetLabel = typeof r.target_label === "string" && r.target_label ? r.target_label : void 0;
    const details = typeof r.details === "string" && r.details ? r.details : void 0;
    return {
      id: String(r.id || ""),
      at: String(r.created_at || ""),
      actorEmail: String(r.actor_email || "admin"),
      actorUid: String(r.actor_uid || ""),
      action: String(r.action || "admin_action"),
      targetType: String(r.target_type || "resource"),
      targetId: String(r.target_id || ""),
      ...targetLabel ? { targetLabel } : {},
      ...details ? { details } : {}
    };
  });
  const total = typeof count === "number" ? count : entries.length;
  return {
    entries,
    total,
    page,
    pageSize,
    hasMore: from + entries.length < total
  };
}
async function recordAdminAuditLog(supabase, user, entry) {
  try {
    await ensureAdminAuditLogMigrated(supabase);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const row = {
      id: `aud-${Date.now().toString(36)}-${crypto6.randomBytes(3).toString("hex")}`,
      created_at: nowIso,
      actor_email: String(user?.email || (user ? "admin" : "system")).slice(0, 120),
      actor_uid: String(user?.uid || "system").slice(0, 80),
      action: String(entry.action || "admin_action").slice(0, 60),
      target_type: String(entry.targetType || "resource").slice(0, 40),
      target_id: String(entry.targetId || "").slice(0, 120),
      target_label: entry.targetLabel ? String(entry.targetLabel).slice(0, 120) : "",
      details: entry.details ? String(entry.details).slice(0, 240) : ""
    };
    const { error } = await supabase.from("admin_audit_logs").insert(row);
    if (error) {
      console.warn("[Admin Audit Log write warning]:", error.message);
    }
  } catch (err) {
    console.warn("[Admin Audit Log write warning]:", err instanceof Error ? err.message : err);
  }
}
function createSupabaseApiRouter() {
  const router = createMicroRouter();
  router.get("/health", (_req, res) => {
    const configured = Boolean(
      process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    );
    res.json({ ok: configured });
  });
  router.get("/auth/me", async (req, res) => {
    res.setHeader?.("Cache-Control", "no-store");
    const rawHeader = req.headers.authorization;
    const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!header || !header.startsWith("Bearer ")) {
      return res.json({ authenticated: false, isAdmin: false });
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      return res.json({ authenticated: false, isAdmin: false });
    }
    try {
      const decoded = await verifyFirebaseIdToken(token);
      if (!isAuthenticatedAccount(decoded)) {
        return res.json({ authenticated: false, isAdmin: false });
      }
      return res.json({
        authenticated: true,
        isAdmin: isRootAdmin(decoded),
        uid: decoded.uid
      });
    } catch {
      return res.status(401).json({
        authenticated: false,
        isAdmin: false,
        error: "Invalid or expired session."
      });
    }
  });
  router.get("/admin/audit-log", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const page = Number(req.query?.page) || 1;
      const pageSize = Number(req.query?.pageSize) || 20;
      const result = await readAdminAuditLog(supabase, page, pageSize);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, "Failed to load admin audit log.");
    }
  });
  router.get("/vendors", async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("vendors").select("*").eq("status", "active").order("updated_at", { ascending: false }).limit(250);
      if (error) throw new Error(error.message);
      res.json({ vendors: (data || []).map((r) => rowToVendor(r)) });
    } catch (err) {
      handleApiError(res, err, "Failed to load vendors.");
    }
  });
  router.get("/vendors/mine", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const query = supabase.from("vendors").select("*");
      const scoped = isRootAdmin(req.user) ? query.order("updated_at", { ascending: false }).limit(500) : query.eq("owner_id", req.user.uid).order("updated_at", { ascending: false });
      const { data, error } = await scoped;
      if (error) throw new Error(error.message);
      res.json({
        vendors: (data || []).map(
          (r) => rowToVendor(r, { includeLegalConsent: true })
        )
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load your storefronts.");
    }
  });
  router.post("/vendors/mine/accept-lead-terms", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const rateCheck = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("vendor-accept-lead-terms", `${user.uid}:${clientIp}`),
        3600,
        20
      );
      if (!rateCheck.allowed) {
        return res.status(429).json({ error: "Too many requests. Please try again shortly." });
      }
      const { data: rows, error } = await supabase.from("vendors").select("*").eq("owner_id", user.uid).limit(100);
      if (error) throw new Error(error.message);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      let updatedCount = 0;
      const updatedVendors = [];
      for (const rawRow of rows || []) {
        const vendorId = String(rawRow.id || "");
        if (!vendorId) continue;
        const extracted = extractGbpAndCustomLinks(rawRow.custom_links);
        const existingConsent = extracted.legalConsent;
        if (existingConsent?.leadTermsAcceptedAt && existingConsent.leadTermsVersion === LEGAL_CONSENT_VERSION) {
          updatedVendors.push(rowToVendor(rawRow, { includeLegalConsent: true }));
          continue;
        }
        const nextConsent = {
          acceptedAt: existingConsent?.acceptedAt || nowIso,
          acceptedByUid: existingConsent?.acceptedByUid || user.uid,
          termsVersion: LEGAL_CONSENT_VERSION,
          privacyVersion: existingConsent?.privacyVersion || LEGAL_CONSENT_VERSION,
          leadTermsAcceptedAt: nowIso,
          leadTermsVersion: LEGAL_CONSENT_VERSION
        };
        const primaryCategory = typeof rawRow.category === "string" ? rawRow.category : "Bakers & Cakes";
        const isPaid = rawRow.plan_tier === "business" || rawRow.plan_tier === "pro";
        const nextCustomLinks = buildStoredCustomLinks(
          rawRow.custom_links,
          void 0,
          void 0,
          void 0,
          void 0,
          void 0,
          primaryCategory,
          true,
          isPaid,
          nextConsent
        );
        const { data: savedRow, error: updErr } = await supabase.from("vendors").update({
          custom_links: nextCustomLinks,
          updated_at: nowIso
        }).eq("id", vendorId).eq("owner_id", user.uid).select("*").maybeSingle();
        if (updErr) throw new Error(updErr.message);
        updatedCount += 1;
        updatedVendors.push(
          rowToVendor(savedRow || { ...rawRow, custom_links: nextCustomLinks }, {
            includeLegalConsent: true
          })
        );
      }
      if (updatedCount > 0) {
        await recordAdminAuditLog(supabase, user, {
          action: "vendor_lead_terms_accepted",
          targetType: "vendor",
          targetId: updatedVendors[0]?.id || user.uid,
          targetLabel: updatedVendors.map((v) => v.name).slice(0, 3).join(", "),
          details: `Accepted updated Terms for quote requests (version ${LEGAL_CONSENT_VERSION}) across ${updatedCount} storefront(s).`
        });
      }
      res.json({
        ok: true,
        updatedCount,
        leadTermsAcceptedAt: nowIso,
        leadTermsVersion: LEGAL_CONSENT_VERSION,
        vendors: updatedVendors
      });
    } catch (err) {
      handleApiError(res, err, "Could not record your acceptance of the updated Terms.");
    }
  });
  router.get("/vendors/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("vendors").select("*").order("updated_at", { ascending: false }).limit(500);
      if (error) throw new Error(error.message);
      res.json({
        vendors: (data || []).map(
          (r) => rowToVendor(r, { includeLegalConsent: true })
        )
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load all storefronts.");
    }
  });
  router.patch(
    "/vendors/admin/:vendorId/products/:productId/shop",
    requireAdmin,
    async (req, res) => {
      try {
        const supabase = getSupabase();
        const user = req.user;
        const vendorId = sanitizeId3(req.params.vendorId);
        const productId = sanitizeId3(req.params.productId);
        const body = req.body || {};
        const { data: existing, error: fetchErr } = await supabase.from("vendors").select("id, name, products").eq("id", vendorId).maybeSingle();
        if (fetchErr) throw new Error(fetchErr.message);
        if (!existing) {
          return res.status(404).json({ error: "Storefront not found." });
        }
        const currentProducts = Array.isArray(existing.products) ? existing.products : [];
        const targetIdx = currentProducts.findIndex((p) => String(p?.id || "") === productId);
        if (targetIdx < 0) {
          return res.status(404).json({ error: "Product not found on this storefront." });
        }
        const target = { ...currentProducts[targetIdx] };
        const detailParts = [];
        if (typeof body.showInShop === "boolean") {
          target.showInShop = body.showInShop;
          detailParts.push(`showInShop=${String(body.showInShop)}`);
        }
        if (isValidShopItemType(body.itemType)) {
          target.itemType = body.itemType;
          detailParts.push(`itemType=${body.itemType}`);
        }
        if (typeof body.adminHiddenFromShop === "boolean") {
          if (body.adminHiddenFromShop) {
            const reason = typeof body.adminHiddenReason === "string" ? stripHtmlAndControl2(body.adminHiddenReason).slice(0, 200) : "";
            if (!reason) {
              return res.status(400).json({ error: "Please enter a short reason before hiding an item from the Shop." });
            }
            target.adminHiddenFromShop = true;
            target.adminHiddenReason = reason;
            detailParts.push(`adminHidden=true (reason: ${reason})`);
          } else {
            delete target.adminHiddenFromShop;
            delete target.adminHiddenReason;
            detailParts.push("adminHidden=false");
          }
        }
        if (typeof body.adminFeaturedInShop === "boolean") {
          if (body.adminFeaturedInShop) {
            target.adminFeaturedInShop = true;
            detailParts.push("featured=true");
          } else {
            delete target.adminFeaturedInShop;
            detailParts.push("featured=false");
          }
        }
        if (detailParts.length === 0) {
          return res.status(400).json({ error: "No valid Shop fields provided." });
        }
        const nextProducts = currentProducts.map((p, idx) => idx === targetIdx ? target : p);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const { data: savedRow, error: updErr } = await supabase.from("vendors").update({ products: nextProducts, updated_at: nowIso }).eq("id", vendorId).select("*").single();
        if (updErr) throw new Error(updErr.message);
        const prodName = typeof target.name === "string" ? target.name : productId;
        await recordAdminAuditLog(supabase, user, {
          action: "admin_shop_item_updated",
          targetType: "vendor_product",
          targetId: `${vendorId}:${productId}`,
          targetLabel: `${String(existing.name || vendorId)} \u2014 ${prodName}`,
          details: detailParts.join(" \xB7 ")
        });
        res.json({
          vendor: rowToVendor(savedRow, { includeLegalConsent: true })
        });
      } catch (err) {
        handleApiError(res, err, "Failed to update Shop item settings.");
      }
    }
  );
  router.post(
    "/vendors/admin/shop/hide-all-menu-items",
    requireAdmin,
    async (req, res) => {
      try {
        const supabase = getSupabase();
        const user = req.user;
        const { data: rows, error } = await supabase.from("vendors").select("id, name, category, custom_links, products").limit(500);
        if (error) throw new Error(error.message);
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        let updatedVendorsCount = 0;
        let updatedItemsCount = 0;
        for (const rawRow of rows || []) {
          const vendorId = String(rawRow.id || "");
          if (!vendorId) continue;
          const products = Array.isArray(rawRow.products) ? rawRow.products : [];
          if (products.length === 0) continue;
          const extracted = extractGbpAndCustomLinks(rawRow.custom_links);
          const vendorMeta = {
            id: vendorId,
            category: typeof rawRow.category === "string" ? rawRow.category : "",
            extraCategories: extracted.extraCategories
          };
          let vendorChanged = false;
          const nextProducts = products.map((p) => {
            const inferred = inferProductItemType(vendorMeta, p);
            const isMenuCandidate = inferred === "menu_item" || isCateringOrLiveCounterVendor(vendorMeta) || isPerGuestPriced(p);
            if (!isMenuCandidate) return p;
            const needsShowUpdate = p.showInShop !== false;
            const needsTypeUpdate = !isValidShopItemType(p.itemType) || p.itemType === "product";
            if (!needsShowUpdate && !needsTypeUpdate) return p;
            vendorChanged = true;
            updatedItemsCount += 1;
            return {
              ...p,
              showInShop: false,
              itemType: p.itemType === "package" ? "package" : "menu_item"
            };
          });
          if (vendorChanged) {
            const { error: updErr } = await supabase.from("vendors").update({ products: nextProducts, updated_at: nowIso }).eq("id", vendorId);
            if (updErr) throw new Error(updErr.message);
            updatedVendorsCount += 1;
          }
        }
        await recordAdminAuditLog(supabase, user, {
          action: "admin_shop_hide_menu_items",
          targetType: "shop",
          targetId: "all-menu-items",
          targetLabel: "Bulk hide menu items from Shop",
          details: `Hidden ${updatedItemsCount} menu item(s) across ${updatedVendorsCount} store(s).`
        });
        res.json({
          ok: true,
          updatedVendorsCount,
          updatedItemsCount
        });
      } catch (err) {
        handleApiError(res, err, "Failed to hide menu items from Shop.");
      }
    }
  );
  router.post("/vendors", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const clientIp = extractClientIp(req.headers, req.ip);
      const body = req.body || {};
      const vendor = body.vendor && typeof body.vendor === "object" ? body.vendor : body;
      if (!admin) {
        const userRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey("vendor-create-user", user.uid),
          60 * 60,
          5
        );
        if (!userRl.allowed) {
          return res.status(429).json({
            error: `Store creation limit reached (5/hour). Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: userRl.retryAfterSeconds
          });
        }
        const ipRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey("vendor-create-ip", clientIp),
          60 * 60,
          10
        );
        if (!ipRl.allowed) {
          return res.status(429).json({
            error: `Too many store signups from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: ipRl.retryAfterSeconds
          });
        }
        await enforceImageUploadRateLimit(
          supabase,
          user.uid,
          clientIp,
          countInlineDataUrls(vendor)
        );
      }
      if (!admin && body.legalConsentAccepted !== true) {
        return res.status(400).json({
          error: "Please accept the Terms of Service, Privacy Policy & Refund Policy before creating your store."
        });
      }
      if (!admin && body.leadTermsAccepted !== true) {
        return res.status(400).json({
          error: "Please agree to the Vendor responsibilities for leads in the Terms before creating your store."
        });
      }
      assertCleanUserText(vendor.name, "Business name");
      assertCleanUserText(vendor.tagline, "Headline");
      assertCleanUserText(vendor.description, "Description");
      assertCleanUserText(vendor.promoBanner, "Promo banner");
      assertCleanUserText(vendor.christmasOffer, "Seasonal offer");
      const resolvedCountry = clampStr2(vendor.country, 2, 60, "India");
      const normalizedWhatsApp = validateAndNormalizePhone(vendor.whatsappNumber, resolvedCountry);
      if (!admin && body.confirmDuplicatePhone !== true) {
        const suffix10 = normalizedWhatsApp.slice(-10);
        const { data: dupRows } = await supabase.from("vendors").select("id, name, slug, whatsapp_number, status").or(`whatsapp_number.eq.${normalizedWhatsApp},whatsapp_number.eq.${suffix10}`).limit(1);
        const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
        if (dup) {
          return res.status(409).json({
            error: `A store named "${String(dup.name || "Existing Store")}" is already registered with this WhatsApp number.`,
            code: "DUPLICATE_PHONE",
            existingVendorName: String(dup.name || "Existing Store"),
            existingVendorSlug: String(dup.slug || "")
          });
        }
      }
      let resolvedStatus = "active";
      if (!admin) {
        const { data: settingsRow } = await supabase.from("site_settings").select("require_vendor_approval").eq("id", "global").maybeSingle();
        if (settingsRow?.require_vendor_approval === true) {
          resolvedStatus = "pending_review";
        }
      }
      const resolvedPlanTier = admin && (vendor.planTier === "pro" || vendor.planTier === "business") ? vendor.planTier : "free";
      const isPaidStore = resolvedPlanTier === "business" || resolvedPlanTier === "pro";
      if (!admin && !isPaidStore && Array.isArray(vendor.products) && vendor.products.length > FREE_PLAN_MAX_PRODUCTS) {
        return res.status(400).json({
          error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items or upgrade to the Business Plan for unlimited products.`
        });
      }
      let vendorId = sanitizeId3(
        vendor.id || `${sanitizeSlug2(vendor.slug || vendor.name)}-${Date.now().toString().slice(-4)}`,
        "vendor"
      );
      const { data: existingIdRow } = await supabase.from("vendors").select("id").eq("id", vendorId).maybeSingle();
      if (existingIdRow) {
        vendorId = sanitizeId3(`${vendorId.slice(0, 96)}-${crypto6.randomBytes(3).toString("hex")}`, "vendor");
      }
      const slug = await ensureUniqueVendorSlug(supabase, vendor.slug || vendor.name);
      const rawImage = typeof vendor.image === "string" && vendor.image.trim() !== "/src/assets/images/cat-bakers.png" ? vendor.image : DEFAULT_FALLBACK_IMAGE;
      const image = await uploadDataUrlIfNeeded(supabase, rawImage, `vendors/${vendorId}/cover`) || DEFAULT_FALLBACK_IMAGE;
      const logo = vendor.logo ? await uploadDataUrlIfNeeded(supabase, vendor.logo, `vendors/${vendorId}/logo`) : null;
      const gallery = Array.isArray(vendor.gallery) ? (await Promise.all(
        vendor.gallery.slice(0, 6).map((g) => uploadDataUrlIfNeeded(supabase, g, `vendors/${vendorId}/gallery`))
      )).filter(Boolean) : [];
      const products = await normalizeProductsForStorage(
        supabase,
        vendorId,
        vendor.products,
        admin || isPaidStore ? 300 : FREE_PLAN_MAX_PRODUCTS
      );
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const legalConsentRecord = body.legalConsentAccepted === true || body.leadTermsAccepted === true ? {
        acceptedAt: nowIso,
        acceptedByUid: user.uid,
        termsVersion: LEGAL_CONSENT_VERSION,
        privacyVersion: LEGAL_CONSENT_VERSION,
        ...body.leadTermsAccepted === true ? {
          leadTermsAcceptedAt: nowIso,
          leadTermsVersion: LEGAL_CONSENT_VERSION
        } : {}
      } : void 0;
      const resolvedCategory = clampStr2(vendor.category, 2, 80, "Bakers & Cakes");
      const resolvedCity = clampStr2(vendor.city, 2, 80, "Hyderabad");
      const row = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name: clampStr2(vendor.name, 2, 100, "My Vendor Studio"),
        marketplace: vendor.marketplace === "party" ? "party" : "food",
        category: resolvedCategory,
        country: resolvedCountry,
        state: clampStr2(vendor.state, 1, 80, "Telangana"),
        city: resolvedCity,
        area: clampStr2(vendor.area || resolvedCity, 1, 100, resolvedCity),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: normalizedWhatsApp,
        // Non-admin storefronts start on Free until Razorpay subscription payment is verified
        plan_tier: resolvedPlanTier,
        monthly_auto_pay: admin ? Boolean(vendor.monthlyAutoPay) : false,
        price_tier: vendor.priceTier === "$" || vendor.priceTier === "$$" || vendor.priceTier === "$$$" || vendor.priceTier === "$$$$" ? vendor.priceTier : "$$",
        starting_price_usd: Math.max(0, Math.min(1e5, Number(vendor.startingPriceUsd) || 0)),
        rating: 0,
        review_count: 0,
        response_time: clampStr2(
          vendor.responseTime || "Replies within 15 mins on WhatsApp",
          2,
          80,
          "Replies within 15 mins on WhatsApp"
        ),
        verified: admin ? Boolean(vendor.verified) : false,
        status: resolvedStatus,
        tagline: clampStr2(vendor.tagline, 1, 200, `${resolvedCategory} in ${resolvedCity}`),
        description: clampStr2(
          vendor.description || vendor.tagline,
          1,
          1500,
          `${resolvedCategory} in ${resolvedCity} \u2014 explore menus, free QR menu & ordering on FindMyBites.`
        ),
        promo_banner: typeof vendor.promoBanner === "string" && vendor.promoBanner.trim() ? stripHtmlAndControl2(vendor.promoBanner).slice(0, 140) || null : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer: typeof vendor.christmasOffer === "string" && vendor.christmasOffer.trim() ? stripHtmlAndControl2(vendor.christmasOffer).slice(0, 160) || null : null,
        service_areas: Array.isArray(vendor.serviceAreas) ? vendor.serviceAreas.map((s) => stripHtmlAndControl2(String(s)).slice(0, 100)).filter(Boolean).slice(0, 25) : [resolvedCity],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates) ? vendor.serviceStates.map((s) => stripHtmlAndControl2(String(s)).slice(0, 80)).filter(Boolean).slice(0, 40) : [],
        specialties: Array.isArray(vendor.specialties) ? vendor.specialties.map((s) => stripHtmlAndControl2(String(s)).slice(0, 100)).filter(Boolean).slice(0, 10) : [resolvedCategory],
        image,
        logo,
        gallery,
        products,
        custom_builder_enabled: admin && isPaidStore && Boolean(vendor.customBuilderEnabled),
        custom_builder_mode: vendor.customBuilderMode === "snackbox" || vendor.customBuilderMode === "mealbox" || vendor.customBuilderMode === "catering" ? vendor.customBuilderMode : null,
        custom_builder_min_qty: vendor.customBuilderMinQty !== void 0 ? Math.max(1, Math.min(5e3, Math.round(Number(vendor.customBuilderMinQty) || 10))) : null,
        custom_builder_packaging_usd: vendor.customBuilderPackagingUsd !== void 0 ? Math.max(0, Math.min(500, Number(vendor.customBuilderPackagingUsd) || 0)) : null,
        bio_handle: sanitizeBioHandle(vendor.bioHandle),
        bio_theme: vendor.bioTheme === "saffron" || vendor.bioTheme === "midnight" || vendor.bioTheme === "party" || vendor.bioTheme === "cream" ? vendor.bioTheme : null,
        instagram_handle: typeof vendor.instagramHandle === "string" && vendor.instagramHandle.trim() ? stripHtmlAndControl2(vendor.instagramHandle).slice(0, 80) : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          vendor.orderingConfig && typeof vendor.orderingConfig === "object" ? { leadModeEnabled: true, ...vendor.orderingConfig } : { enabled: true, leadModeEnabled: true },
          vendor.extraCategories,
          resolvedCategory,
          admin,
          admin || isPaidStore,
          legalConsentRecord
        ),
        claim_status: "none",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { data, error } = await supabase.from("vendors").insert(row).select("*").single();
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(supabase, user, {
        action: admin ? "vendor_created_by_admin" : "vendor_signup",
        targetType: "vendor",
        targetId: vendorId,
        targetLabel: row.name,
        details: `status=${resolvedStatus} \xB7 city=${resolvedCity} \xB7 category=${resolvedCategory} \xB7 products=${products.length}${legalConsentRecord ? ` \xB7 terms=${LEGAL_CONSENT_VERSION}` : ""}`
      });
      res.status(201).json({ vendor: rowToVendor(data, { includeLegalConsent: true }) });
    } catch (err) {
      handleApiError(res, err, "Failed to create storefront.");
    }
  });
  router.patch("/vendors/:vendorId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId3(req.params.vendorId);
      const { data: existing, error: fetchErr } = await supabase.from("vendors").select("id, owner_id, status, plan_tier, category, country, whatsapp_number, custom_links, products").eq("id", vendorId).maybeSingle();
      if (fetchErr) throw new Error(fetchErr.message);
      if (!existing) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (!admin && existing.owner_id !== user.uid) {
        return res.status(403).json({ error: "You do not have permission to edit this storefront." });
      }
      const updates = req.body || {};
      if (!admin) {
        const clientIp = extractClientIp(req.headers, req.ip);
        await enforceImageUploadRateLimit(
          supabase,
          user.uid,
          clientIp,
          countInlineDataUrls(updates)
        );
      }
      assertCleanUserText(updates.name, "Business name");
      assertCleanUserText(updates.tagline, "Headline");
      assertCleanUserText(updates.description, "Description");
      assertCleanUserText(updates.promoBanner, "Promo banner");
      assertCleanUserText(updates.christmasOffer, "Seasonal offer");
      const patch = {
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (updates.name !== void 0) patch.name = clampStr2(updates.name, 2, 100, "Vendor");
      if (updates.category !== void 0) {
        patch.category = clampStr2(updates.category, 2, 80, "Bakers & Cakes");
      }
      if (updates.slug !== void 0) {
        patch.slug = await ensureUniqueVendorSlug(supabase, updates.slug, vendorId);
      }
      if (updates.tagline !== void 0) patch.tagline = clampStr2(updates.tagline, 1, 200, "Local vendor");
      if (updates.description !== void 0)
        patch.description = clampStr2(updates.description, 1, 1500, "Local vendor");
      if (updates.promoBanner !== void 0)
        patch.promo_banner = stripHtmlAndControl2(String(updates.promoBanner || "")).slice(0, 140) || null;
      if (updates.christmasSpecial !== void 0)
        patch.christmas_special = Boolean(updates.christmasSpecial);
      if (updates.christmasOffer !== void 0)
        patch.christmas_offer = stripHtmlAndControl2(String(updates.christmasOffer || "")).slice(0, 160) || null;
      if (updates.bioHandle !== void 0) {
        const cleanHandle = String(updates.bioHandle || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
        patch.bio_handle = cleanHandle.length >= 2 ? cleanHandle : null;
      }
      if (updates.bioTheme === "saffron" || updates.bioTheme === "midnight" || updates.bioTheme === "party" || updates.bioTheme === "cream") {
        patch.bio_theme = updates.bioTheme;
      }
      if (updates.instagramHandle !== void 0)
        patch.instagram_handle = stripHtmlAndControl2(String(updates.instagramHandle || "")).slice(0, 80) || null;
      let phoneChangedByNonAdmin = false;
      if (updates.whatsappNumber !== void 0) {
        const nextWhatsApp = validateAndNormalizePhone(
          updates.whatsappNumber,
          typeof updates.country === "string" && updates.country.trim() || existing.country || "India"
        );
        const prevWhatsAppDigits = sanitizeDigits(existing.whatsapp_number);
        const phoneActuallyChanged = nextWhatsApp !== prevWhatsAppDigits && nextWhatsApp.slice(-10) !== prevWhatsAppDigits.slice(-10);
        if (phoneActuallyChanged) {
          if (!(admin && updates.confirmDuplicatePhone === true)) {
            const suffix10 = nextWhatsApp.slice(-10);
            const { data: dupRows } = await supabase.from("vendors").select("id, name, slug, whatsapp_number, status").neq("id", vendorId).or(`whatsapp_number.eq.${nextWhatsApp},whatsapp_number.eq.${suffix10}`).limit(1);
            const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
            if (dup) {
              return res.status(409).json({
                error: `A store named "${String(dup.name || "Existing Store")}" is already registered with this WhatsApp number.`,
                code: "DUPLICATE_PHONE",
                existingVendorName: String(dup.name || "Existing Store"),
                existingVendorSlug: String(dup.slug || "")
              });
            }
          }
          if (!admin) {
            phoneChangedByNonAdmin = true;
          }
        }
        patch.whatsapp_number = nextWhatsApp;
      }
      if (updates.planTier === "free" || updates.planTier === "pro" || updates.planTier === "business") {
        const currentlyPaid = existing.plan_tier === "business" || existing.plan_tier === "pro";
        const wantsPaid = updates.planTier === "business" || updates.planTier === "pro";
        if (admin || !wantsPaid || currentlyPaid) {
          patch.plan_tier = updates.planTier;
        }
      }
      const effectivePlanTier = (typeof patch.plan_tier === "string" ? patch.plan_tier : existing.plan_tier) || "free";
      const effectiveIsPaid = effectivePlanTier === "business" || effectivePlanTier === "pro";
      const hasShopVisibilityUpdate = isValidVendorShopVisibility(updates.shopVisibility);
      if (Array.isArray(updates.customLinks) || updates.googleMapsUrl !== void 0 || updates.googleReviewUrl !== void 0 || updates.orderingConfig !== void 0 || hasShopVisibilityUpdate || updates.extraCategories !== void 0 || updates.category !== void 0 || phoneChangedByNonAdmin) {
        const resolvedPrimaryCategory = String(
          patch.category || existing.category || "Bakers & Cakes"
        );
        const existingOrderingForMerge = extractGbpAndCustomLinks(existing.custom_links).orderingConfig;
        const mergedOrderingConfig = updates.orderingConfig !== void 0 ? {
          ...updates.orderingConfig,
          ...hasShopVisibilityUpdate ? { shopVisibility: updates.shopVisibility } : {}
        } : hasShopVisibilityUpdate ? {
          ...existingOrderingForMerge || { enabled: true },
          shopVisibility: updates.shopVisibility
        } : void 0;
        patch.custom_links = buildStoredCustomLinks(
          existing.custom_links,
          updates.customLinks,
          updates.googleMapsUrl,
          updates.googleReviewUrl,
          mergedOrderingConfig,
          updates.extraCategories,
          resolvedPrimaryCategory,
          admin,
          admin || effectiveIsPaid,
          void 0,
          phoneChangedByNonAdmin
        );
      }
      if (updates.monthlyAutoPay !== void 0) {
        if (admin || updates.monthlyAutoPay === false) {
          patch.monthly_auto_pay = Boolean(updates.monthlyAutoPay);
        }
      }
      if (updates.startingPriceUsd !== void 0) {
        patch.starting_price_usd = Math.max(
          0,
          Math.min(1e5, Number(updates.startingPriceUsd) || 0)
        );
      }
      if (updates.status === "active" || updates.status === "paused" || updates.status === "pending_review") {
        if (admin || existing.status !== "pending_review" && updates.status !== "pending_review") {
          patch.status = updates.status;
        }
      }
      if (updates.lat !== void 0)
        patch.lat = Math.max(-90, Math.min(90, Number(updates.lat) || 0));
      if (updates.lng !== void 0)
        patch.lng = Math.max(-180, Math.min(180, Number(updates.lng) || 0));
      if (updates.image !== void 0) {
        const rawPatchImage = typeof updates.image === "string" && updates.image.trim() !== "/src/assets/images/cat-bakers.png" ? updates.image : DEFAULT_FALLBACK_IMAGE;
        patch.image = await uploadDataUrlIfNeeded(supabase, rawPatchImage, `vendors/${vendorId}/cover`) || DEFAULT_FALLBACK_IMAGE;
      }
      if (updates.logo !== void 0) {
        patch.logo = updates.logo ? await uploadDataUrlIfNeeded(supabase, updates.logo, `vendors/${vendorId}/logo`) : null;
      }
      if (Array.isArray(updates.gallery)) {
        patch.gallery = (await Promise.all(
          updates.gallery.slice(0, 6).map((g) => uploadDataUrlIfNeeded(supabase, g, `vendors/${vendorId}/gallery`))
        )).filter(Boolean);
      }
      if (Array.isArray(updates.products)) {
        if (!admin && !effectiveIsPaid && updates.products.length > FREE_PLAN_MAX_PRODUCTS) {
          return res.status(400).json({
            error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Upgrade to the Business Plan for unlimited products.`
          });
        }
        patch.products = await normalizeProductsForStorage(
          supabase,
          vendorId,
          updates.products,
          admin || effectiveIsPaid ? 300 : FREE_PLAN_MAX_PRODUCTS,
          {
            allowAdminShopFields: admin,
            existingProducts: existing.products
          }
        );
      }
      if (updates.customBuilderEnabled !== void 0) {
        patch.custom_builder_enabled = effectiveIsPaid && Boolean(updates.customBuilderEnabled);
      } else if (!effectiveIsPaid && patch.plan_tier === "free") {
        patch.custom_builder_enabled = false;
      }
      if (updates.customBuilderMode === "snackbox" || updates.customBuilderMode === "mealbox" || updates.customBuilderMode === "catering") {
        patch.custom_builder_mode = updates.customBuilderMode;
      }
      if (updates.customBuilderMinQty !== void 0) {
        patch.custom_builder_min_qty = Math.max(
          1,
          Math.min(5e3, Math.round(Number(updates.customBuilderMinQty) || 10))
        );
      }
      if (updates.customBuilderPackagingUsd !== void 0) {
        patch.custom_builder_packaging_usd = Math.max(
          0,
          Math.min(500, Number(updates.customBuilderPackagingUsd) || 0)
        );
      }
      if (typeof updates.city === "string" && updates.city.trim()) {
        patch.city = clampStr2(updates.city, 2, 80, "Hyderabad");
      }
      if (typeof updates.state === "string" && updates.state.trim()) {
        patch.state = clampStr2(updates.state, 2, 80, "Telangana");
      }
      if (typeof updates.area === "string" && updates.area.trim()) {
        patch.area = clampStr2(updates.area, 1, 100, "City Center");
      }
      if (Array.isArray(updates.serviceAreas)) {
        patch.service_areas = updates.serviceAreas.map((s) => String(s).trim().slice(0, 100)).filter(Boolean).slice(0, 25);
      }
      if (updates.allStatesCoverage !== void 0) {
        patch.all_states_coverage = Boolean(updates.allStatesCoverage);
      }
      if (Array.isArray(updates.serviceStates)) {
        patch.service_states = updates.serviceStates.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 40);
      }
      if (admin) {
        if (updates.verified !== void 0) {
          if (updates.verified === true) {
            const effectiveCustomLinks = patch.custom_links ?? existing.custom_links;
            const effectiveOrdering = extractGbpAndCustomLinks(effectiveCustomLinks).orderingConfig;
            const submittedFssai = updates.orderingConfig && typeof updates.orderingConfig === "object" && typeof updates.orderingConfig.fssaiNumber === "string" ? String(updates.orderingConfig.fssaiNumber).replace(/[\s-]+/g, "") : effectiveOrdering?.fssaiNumber;
            if (submittedFssai && !/^\d{14}$/.test(submittedFssai)) {
              return res.status(400).json({
                error: "FSSAI license number must be exactly 14 digits before approving verification."
              });
            }
          }
          patch.verified = Boolean(updates.verified);
        }
        if (updates.seoTitle !== void 0)
          patch.seo_title = String(updates.seoTitle || "").trim().slice(0, 120) || null;
        if (updates.seoDescription !== void 0)
          patch.seo_description = String(updates.seoDescription || "").trim().slice(0, 240) || null;
        if (updates.seoKeywords !== void 0)
          patch.seo_keywords = String(updates.seoKeywords || "").trim().slice(0, 300) || null;
      }
      const { data, error } = await supabase.from("vendors").update(patch).eq("id", vendorId).select("*").single();
      if (error) throw new Error(error.message);
      if (admin) {
        const changedKeys = Object.keys(patch).filter((k) => k !== "updated_at");
        const detailParts = [];
        if (patch.status !== void 0) detailParts.push(`status=${String(patch.status)}`);
        if (patch.plan_tier !== void 0) detailParts.push(`plan=${String(patch.plan_tier)}`);
        if (patch.verified !== void 0) detailParts.push(`verified=${String(patch.verified)}`);
        if (detailParts.length === 0) detailParts.push(`fields: ${changedKeys.slice(0, 5).join(", ")}`);
        await recordAdminAuditLog(supabase, user, {
          action: "vendor_updated",
          targetType: "vendor",
          targetId: vendorId,
          targetLabel: String(data?.name || vendorId),
          details: detailParts.join(" \xB7 ")
        });
      }
      res.json({ vendor: rowToVendor(data) });
    } catch (err) {
      handleApiError(res, err, "Failed to update storefront.");
    }
  });
  router.delete("/vendors/:vendorId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const vendorId = sanitizeId3(req.params.vendorId);
      const { data: existing } = await supabase.from("vendors").select("owner_id, name").eq("id", vendorId).maybeSingle();
      if (!existing) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (!admin && existing.owner_id !== user.uid) {
        return res.status(403).json({ error: "Not allowed to delete this storefront." });
      }
      const { error } = await supabase.from("vendors").delete().eq("id", vendorId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "vendor_deleted",
          targetType: "vendor",
          targetId: vendorId,
          targetLabel: String(existing.name || vendorId),
          details: "Storefront permanently deleted"
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete storefront.");
    }
  });
  router.post("/users/ensure", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const fallbackSaved = Array.isArray(req.body?.fallbackSavedIds) ? req.body.fallbackSavedIds.slice(0, 50).map((s) => String(s).slice(0, 100)) : [];
      const { data: existing, error: getErr } = await supabase.from("user_profiles").select("saved_vendor_ids").eq("uid", user.uid).maybeSingle();
      if (getErr) throw new Error(getErr.message);
      if (existing) {
        return res.json({
          savedVendorIds: Array.isArray(existing.saved_vendor_ids) ? existing.saved_vendor_ids : fallbackSaved
        });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { error: upsertErr } = await supabase.from("user_profiles").upsert(
        {
          uid: user.uid,
          display_name: clampStr2(
            req.body?.displayName || user.name || user.email?.split("@")[0] || "Member",
            1,
            100,
            "Member"
          ),
          email: clampStr2(user.email || "user@example.com", 3, 160, "user@example.com"),
          saved_vendor_ids: fallbackSaved,
          created_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: "uid", ignoreDuplicates: true }
      );
      if (upsertErr) throw new Error(upsertErr.message);
      const { data: confirmed } = await supabase.from("user_profiles").select("saved_vendor_ids").eq("uid", user.uid).maybeSingle();
      res.json({
        savedVendorIds: Array.isArray(confirmed?.saved_vendor_ids) ? confirmed.saved_vendor_ids : fallbackSaved
      });
    } catch (err) {
      handleApiError(res, err, "Failed to sync user profile.");
    }
  });
  router.put("/users/saved", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const saved = Array.isArray(req.body?.savedVendorIds) ? req.body.savedVendorIds.slice(0, 50).map((s) => String(s).slice(0, 100)) : [];
      const { error } = await supabase.from("user_profiles").upsert(
        {
          uid: user.uid,
          display_name: clampStr2(user.name || user.email?.split("@")[0] || "Member", 1, 100, "Member"),
          email: clampStr2(user.email || "user@example.com", 3, 160, "user@example.com"),
          saved_vendor_ids: saved,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "uid" }
      );
      if (error) throw new Error(error.message);
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to save shortlist.");
    }
  });
  router.get("/bookings/mine", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("bookings").select("*").eq("customer_id", req.user.uid).order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || []).filter((r) => !isPlatformLeadRow(r)).map((r) => rowToBooking(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load your bookings.");
    }
  });
  router.get("/bookings/leads", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("bookings").select("*").eq("vendor_owner_id", req.user.uid).order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || []).filter((r) => !isPlatformLeadRow(r)).map((r) => rowToBooking(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load vendor leads.");
    }
  });
  router.get("/bookings/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("bookings").select("*").not("id", "like", "lead-%").order("created_at", { ascending: false }).limit(300);
      if (error) throw new Error(error.message);
      res.json({
        bookings: (data || []).filter((r) => !isPlatformLeadRow(r)).map((r) => rowToBooking(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load all bookings.");
    }
  });
  router.post("/vendors/:vendorId/report", async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("store-report-ip", clientIp),
        15 * 60,
        5
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many reports submitted from this device. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: rl.retryAfterSeconds
        });
      }
      const vendorId = sanitizeId3(req.params.vendorId);
      const { data: vendorRow } = await supabase.from("vendors").select("id, name, slug, city, state, country").eq("id", vendorId).maybeSingle();
      if (!vendorRow) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      let reporterUid = "guest";
      let reporterEmail = "";
      try {
        const authHeader = String(req.headers?.authorization || "");
        if (authHeader.startsWith("Bearer ")) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) {
            reporterUid = decoded.uid;
            reporterEmail = decoded.email || "";
          }
        }
      } catch {
      }
      const reason = clampStr2(req.body?.reason, 3, 100, "Store issue");
      const rawDetails = clampStr2(req.body?.details, 5, 600, "");
      if (!rawDetails || rawDetails.length < 5) {
        return res.status(400).json({ error: "Please share a brief note (at least 5 characters) explaining the issue." });
      }
      const reporterContact = clampStr2(
        req.body?.reporterContact || reporterEmail,
        0,
        80,
        "Anonymous visitor"
      );
      const reportId = sanitizeId3(`rep-${Date.now()}-${crypto6.randomBytes(2).toString("hex")}`, "rep");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const formattedDetails = `[STORE REPORT] Store: ${String(vendorRow.name)} (/v/${String(vendorRow.slug)} \xB7 id:${String(vendorRow.id)}) | Reason: ${reason} | Details: ${rawDetails} | Reporter: ${reporterContact}`.slice(0, 800);
      const row = {
        id: reportId,
        customer_id: reporterUid,
        customer_name: reporterContact.slice(0, 60) || "Visitor",
        occasion: "Store Report",
        categories: ["Store Report"],
        country: String(vendorRow.country || "India"),
        state: String(vendorRow.state || "Telangana"),
        city: String(vendorRow.city || "Hyderabad"),
        event_date: nowIso.slice(0, 10),
        guests: 1,
        budget_usd: 0,
        details: formattedDetails,
        status: "open",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { error } = await supabase.from("event_requests").insert(row);
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(
        supabase,
        { uid: reporterUid, email: reporterEmail || void 0, name: reporterContact },
        {
          action: "store_reported",
          targetType: "vendor",
          targetId: String(vendorRow.id),
          targetLabel: String(vendorRow.name),
          details: `${reason} \u2014 ${rawDetails.slice(0, 120)}`
        }
      );
      res.status(201).json({ ok: true, id: reportId });
    } catch (err) {
      handleApiError(res, err, "Could not submit store report.");
    }
  });
  router.post("/bookings", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const userRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("booking-create-user", user.uid),
        15 * 60,
        15
      );
      if (!userRl.allowed) {
        return res.status(429).json({
          error: `Too many enquiries sent. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("booking-create-ip", clientIp),
        15 * 60,
        25
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many enquiries from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const b = req.body?.booking || req.body || {};
      const vendorId = sanitizeId3(b.vendorId || "vendor");
      let resolvedVendorOwnerId = "platform";
      if (vendorId !== "box-and-bite") {
        const { data: vendorRow, error: vendorErr } = await supabase.from("vendors").select("id, owner_id").eq("id", vendorId).maybeSingle();
        if (vendorErr) throw new Error(vendorErr.message);
        if (!vendorRow) {
          return res.status(404).json({ error: "Storefront not found." });
        }
        resolvedVendorOwnerId = String(vendorRow.owner_id || "platform");
      }
      const bookingId = sanitizeId3(b.id || `bk-${Date.now()}`, "bk");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const row = {
        id: bookingId,
        reference: sanitizeId3(b.reference || bookingId, "ref"),
        customer_id: user.uid,
        vendor_id: vendorId,
        vendor_owner_id: resolvedVendorOwnerId,
        vendor_name: clampStr2(b.vendorName, 1, 120, "Vendor"),
        vendor_city: clampStr2(b.vendorCity, 1, 120, "City"),
        vendor_category: clampStr2(b.vendorCategory, 1, 80, "Events"),
        package_name: clampStr2(b.packageName, 1, 240, "Event Package"),
        estimated_usd: Math.max(0, Math.min(5e5, Number(b.estimatedUsd) || 0)),
        event_date: clampStr2(b.eventDate, 6, 30, "2026-12-20"),
        guests: Math.max(1, Math.min(1e5, Math.round(Number(b.guests) || 50))),
        customer_name: clampStr2(b.customerName, 1, 100, "Customer"),
        customer_email: clampStr2(b.customerEmail, 3, 160, user.email || "customer@example.com"),
        notes: typeof b.notes === "string" ? stripHtmlAndControl2(b.notes).slice(0, 1e3) : "",
        status: "Confirmed Enquiry",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { data, error } = await supabase.from("bookings").insert(row).select("*").single();
      if (error) throw new Error(error.message);
      res.status(201).json({ booking: rowToBooking(data) });
    } catch (err) {
      handleApiError(res, err, "Failed to create booking enquiry.");
    }
  });
  router.get("/vendors/:vendorId/order-counts", async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId3(req.params.vendorId);
      const todayIso = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
      const { data, error } = await supabase.from("bookings").select("id, event_date, status").eq("vendor_id", vendorId).gte("event_date", todayIso);
      if (error) throw new Error(error.message);
      const countsByDate = {};
      for (const row of data || []) {
        const rec = row;
        if (typeof rec.id === "string" && rec.id.startsWith("lead-")) continue;
        const st = String(rec.status || "");
        if (st === "Cancelled") continue;
        const dt = String(rec.event_date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) continue;
        countsByDate[dt] = (countsByDate[dt] || 0) + 1;
      }
      res.json({ countsByDate });
    } catch (err) {
      handleApiError(res, err, "Failed to load daily order availability.");
    }
  });
  function parseTimeSlotStartHour(slotRaw) {
    if (typeof slotRaw !== "string" || !slotRaw.trim()) return null;
    const m = slotRaw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (!m) return null;
    let h = Number(m[1]);
    const mins = m[2] ? Number(m[2]) : 0;
    const ampm = m[3].toUpperCase();
    if (ampm === "PM" && h < 12) h += 12;
    if (ampm === "AM" && h === 12) h = 0;
    return h + mins / 60;
  }
  const handleCreateDirectOrder = async (req, res) => {
    try {
      const supabase = getSupabase();
      let customerId = "guest";
      let customerEmailFallback = "";
      try {
        const authHeader = String(req.headers?.authorization || "");
        if (authHeader.startsWith("Bearer ")) {
          const decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
          if (decoded?.uid) {
            customerId = decoded.uid;
            customerEmailFallback = decoded.email || "";
          }
        }
      } catch {
      }
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("orders-direct-ip", clientIp),
        15 * 60,
        customerId === "guest" ? 10 : 20
      );
      if (!ipRl.allowed) {
        res.status(429).json({
          error: `Too many order requests from this device. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds
        });
        return;
      }
      if (customerId !== "guest") {
        const userRl = await checkServerlessRateLimit(
          supabase,
          hashRateLimitKey("orders-direct-user", customerId),
          15 * 60,
          10
        );
        if (!userRl.allowed) {
          res.status(429).json({
            error: `Too many order requests from this account. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
            retryAfterSeconds: userRl.retryAfterSeconds
          });
          return;
        }
      }
      const b = req.body?.order || req.body || {};
      const vendorId = sanitizeId3(b.vendorId || "vendor");
      const { data: vendorRow } = await supabase.from("vendors").select("id, owner_id, name, city, category, plan_tier, custom_links, products").eq("id", vendorId).maybeSingle();
      const eventDate = clampStr2(b.eventDate, 6, 30, (/* @__PURE__ */ new Date()).toISOString().split("T")[0]);
      const normalizedDate = eventDate.slice(0, 10);
      const extracted = vendorRow ? extractGbpAndCustomLinks(vendorRow.custom_links) : {};
      const oc = extracted.orderingConfig;
      const vendorPlan = String(vendorRow?.plan_tier || "free");
      const isBusinessVendor = Boolean(vendorRow && (vendorPlan === "business" || vendorPlan === "pro"));
      if (vendorRow && !isBusinessVendor) {
        res.status(403).json({
          error: "Direct online ordering is available on Business Plan stores. Please tap WhatsApp to send your order directly to this vendor."
        });
        return;
      }
      if (isBusinessVendor && vendorRow) {
        if (oc?.blockedDates && oc.blockedDates.includes(normalizedDate)) {
          res.status(400).json({
            error: `Orders are closed on ${normalizedDate} (vendor holiday). Please choose another date.`
          });
          return;
        }
        if (oc?.maxOrdersPerDay && oc.maxOrdersPerDay > 0 && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
          const { data: existingOrders } = await supabase.from("bookings").select("id, status").eq("vendor_id", vendorRow.id).eq("event_date", normalizedDate);
          const activeCount = (existingOrders || []).filter(
            (r) => String(r.status || "") !== "Cancelled"
          ).length;
          if (activeCount >= oc.maxOrdersPerDay) {
            res.status(400).json({
              error: `All ${oc.maxOrdersPerDay} order slots for ${normalizedDate} are booked. Please choose another date.`
            });
            return;
          }
        }
      }
      const storedProducts = Array.isArray(vendorRow?.products) ? vendorRow.products : [];
      const rawItems = Array.isArray(b.items) ? b.items : [];
      let serverSubtotalUsd = null;
      let maxItemAdvanceHours = 0;
      if (vendorRow && rawItems.length > 0 && storedProducts.length > 0) {
        let computed = 0;
        let matchedAny = false;
        for (const rawItem of rawItems.slice(0, 50)) {
          if (!rawItem || typeof rawItem !== "object") continue;
          const it = rawItem;
          const productId = typeof it.productId === "string" ? it.productId.trim() : "";
          const qty = Math.max(1, Math.min(200, Math.round(Number(it.qty) || 1)));
          const product = storedProducts.find((p) => String(p.id || "") === productId);
          if (!product) continue;
          if (product.inStock === false) {
            res.status(400).json({
              error: `"${String(product.name || "Item")}" is currently sold out.`
            });
            return;
          }
          let unitUsd = Number(product.priceUsd) || 0;
          const variantLabel = typeof it.variantLabel === "string" ? it.variantLabel.trim() : "";
          if (variantLabel && Array.isArray(product.variants)) {
            const matchedVariant = product.variants.find(
              (v) => String(v.label || "").trim().toLowerCase() === variantLabel.toLowerCase()
            );
            if (matchedVariant && Number(matchedVariant.priceUsd) > 0) {
              unitUsd = Number(matchedVariant.priceUsd);
            }
          }
          const itemAdv = Number(product.advanceHours) || 0;
          if (itemAdv > maxItemAdvanceHours) maxItemAdvanceHours = itemAdv;
          computed += unitUsd * qty;
          matchedAny = true;
        }
        if (matchedAny) {
          serverSubtotalUsd = Number(computed.toFixed(2));
        }
      }
      const requiredAdvanceHours = Math.max(
        Math.max(0, Number(oc?.minAdvanceHours) || 0),
        maxItemAdvanceHours
      );
      if (requiredAdvanceHours > 0 && /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate)) {
        const slotHour = parseTimeSlotStartHour(b.timeSlot);
        const hh = slotHour !== null ? Math.floor(slotHour) : 23;
        const mm = slotHour !== null ? Math.round((slotHour - hh) * 60) : 59;
        const pad2 = (n) => String(Math.max(0, Math.min(59, n))).padStart(2, "0");
        const targetMs = Date.parse(`${normalizedDate}T${pad2(hh)}:${pad2(mm)}:00+05:30`);
        if (Number.isFinite(targetMs)) {
          const minAllowedMs = Date.now() + requiredAdvanceHours * 36e5 - 5 * 6e4;
          if (targetMs < minAllowedMs) {
            res.status(400).json({
              error: `This order requires at least ${requiredAdvanceHours} hours advance notice (lead time). Please choose a later date or time slot.`
            });
            return;
          }
        }
      }
      const fulfillmentMode = b.fulfillment === "pickup" ? "pickup" : "delivery";
      const baseSubtotalUsd = serverSubtotalUsd !== null ? serverSubtotalUsd : Math.max(0, Math.min(5e5, Number(b.estimatedUsd) || 0));
      let discountUsd = 0;
      const submittedPromoCode = typeof b.promoCode === "string" ? b.promoCode.trim().toUpperCase() : "";
      if (submittedPromoCode && vendorRow) {
        const activePromos = (oc?.promoCodes || []).filter((p) => p.active !== false);
        const matchedPromo = activePromos.find(
          (p) => p.code.trim().toUpperCase() === submittedPromoCode
        );
        if (!matchedPromo) {
          res.status(400).json({
            error: `Promo code "${submittedPromoCode}" is invalid or no longer active.`
          });
          return;
        }
        if (matchedPromo.expiresAt && /^\d{4}-\d{2}-\d{2}$/.test(matchedPromo.expiresAt)) {
          const todayIst = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
          if (todayIst > matchedPromo.expiresAt) {
            res.status(400).json({
              error: `Promo code "${submittedPromoCode}" has expired.`
            });
            return;
          }
        }
        if (matchedPromo.minOrderUsd && baseSubtotalUsd < matchedPromo.minOrderUsd) {
          res.status(400).json({
            error: `Order does not meet the minimum order value for promo code "${submittedPromoCode}".`
          });
          return;
        }
        discountUsd = matchedPromo.type === "percent" ? baseSubtotalUsd * matchedPromo.value / 100 : matchedPromo.value;
        discountUsd = Math.min(baseSubtotalUsd, Math.max(0, Number(discountUsd.toFixed(2))));
      }
      let finalEstimatedUsd = Math.max(0, Math.min(5e5, Number(b.estimatedUsd) || 0));
      if (serverSubtotalUsd !== null) {
        let deliveryFeeUsd = 0;
        if (fulfillmentMode === "delivery" && (oc?.deliveryFeeUsd || 0) > 0) {
          const freeAbove = oc?.freeDeliveryAboveUsd || 0;
          deliveryFeeUsd = freeAbove > 0 && serverSubtotalUsd >= freeAbove ? 0 : oc.deliveryFeeUsd;
        }
        finalEstimatedUsd = Math.max(
          0,
          Number((serverSubtotalUsd + deliveryFeeUsd - discountUsd).toFixed(2))
        );
      }
      const randomCode = Math.floor(1e3 + Math.random() * 9e3);
      const orderRef = sanitizeId3(b.reference || `ORD-${randomCode}`, "ORD");
      const orderId = sanitizeId3(b.id || `ord-${Date.now()}-${randomCode}`, "ord");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (typeof b.notes === "string") {
        assertCleanUserText(b.notes, "Order notes");
      }
      const row = {
        id: orderId,
        reference: orderRef,
        customer_id: customerId,
        vendor_id: vendorRow?.id || vendorId,
        vendor_owner_id: String(vendorRow?.owner_id || "platform"),
        vendor_name: clampStr2(vendorRow?.name || b.vendorName, 1, 120, "Vendor"),
        vendor_city: clampStr2(vendorRow?.city || b.vendorCity, 1, 120, "City"),
        vendor_category: clampStr2(vendorRow?.category || b.vendorCategory, 1, 80, "Online Order"),
        package_name: clampStr2(b.packageName, 1, 240, "Online Order"),
        estimated_usd: finalEstimatedUsd,
        event_date: eventDate,
        guests: Math.max(1, Math.min(1e4, Math.round(Number(b.guests) || 1))),
        customer_name: clampStr2(b.customerName, 1, 100, "Customer"),
        customer_email: clampStr2(
          b.customerEmail || b.customerPhone || customerEmailFallback,
          3,
          160,
          "guest-order"
        ),
        notes: typeof b.notes === "string" ? stripHtmlAndControl2(b.notes).slice(0, 1200) : "",
        status: "New Order",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { data, error } = await supabase.from("bookings").insert(row).select("*").single();
      if (error) throw new Error(error.message);
      res.status(201).json({ booking: rowToBooking(data) });
    } catch (err) {
      handleApiError(res, err, "Failed to place direct online order.");
    }
  };
  router.post("/orders/direct", handleCreateDirectOrder);
  router.post("/bookings/direct", handleCreateDirectOrder);
  router.patch("/bookings/:bookingId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const bookingId = sanitizeId3(req.params.bookingId);
      if (bookingId.startsWith("lead-")) {
        return res.status(400).json({ error: "Quote leads cannot be modified through this endpoint." });
      }
      const nextStatus = req.body?.status;
      const validStatuses = /* @__PURE__ */ new Set([
        "New Order",
        "Accepted",
        "Preparing",
        "Out for Delivery",
        "Confirmed Enquiry",
        "Completed",
        "Cancelled"
      ]);
      if (typeof nextStatus !== "string" || !validStatuses.has(nextStatus)) {
        return res.status(400).json({ error: "Invalid booking or order status." });
      }
      const { data: existing } = await supabase.from("bookings").select("customer_id, vendor_owner_id, status").eq("id", bookingId).maybeSingle();
      if (!existing) return res.status(404).json({ error: "Booking not found." });
      const isCustomer = existing.customer_id === user.uid;
      const isVendorOwner = existing.vendor_owner_id === user.uid;
      if (!admin && !isCustomer && !isVendorOwner) {
        return res.status(403).json({ error: "Permission denied." });
      }
      if (!admin && (existing.status === "Completed" || existing.status === "Cancelled")) {
        return res.status(400).json({ error: "Order is already finalized." });
      }
      if (!admin && isCustomer && !isVendorOwner && nextStatus !== "Cancelled") {
        return res.status(403).json({ error: "Customers can only cancel an order." });
      }
      const { error } = await supabase.from("bookings").update({ status: nextStatus, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", bookingId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "booking_status_updated",
          targetType: "booking",
          targetId: bookingId,
          details: `status=${nextStatus}`
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to update booking status.");
    }
  });
  router.delete("/bookings/:bookingId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const bookingId = sanitizeId3(req.params.bookingId);
      if (bookingId.startsWith("lead-")) {
        return res.status(400).json({ error: "Quote leads cannot be deleted through this endpoint." });
      }
      const { data: existing } = await supabase.from("bookings").select("customer_id, reference, vendor_name").eq("id", bookingId).maybeSingle();
      if (!existing) return res.status(404).json({ error: "Booking not found." });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const { error } = await supabase.from("bookings").delete().eq("id", bookingId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "booking_deleted",
          targetType: "booking",
          targetId: bookingId,
          targetLabel: String(existing.reference || existing.vendor_name || bookingId),
          details: "Booking record deleted by admin"
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete booking.");
    }
  });
  router.get("/reviews", async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId3(req.query.vendorId);
      const { data, error } = await supabase.from("reviews").select("*").eq("vendor_id", vendorId).order("created_at", { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      res.json({ reviews: (data || []).map((r) => rowToReview(r)) });
    } catch (err) {
      handleApiError(res, err, "Failed to load reviews.");
    }
  });
  router.get("/reviews/recent", async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data: reviewRows, error } = await supabase.from("reviews").select("*").order("created_at", { ascending: false }).limit(30);
      if (error) throw new Error(error.message);
      const rawReviews = reviewRows || [];
      const vendorIds = Array.from(
        new Set(
          rawReviews.map((r) => typeof r.vendor_id === "string" ? r.vendor_id : "").filter(Boolean)
        )
      );
      if (vendorIds.length === 0) {
        return res.json({ reviews: [] });
      }
      const { data: vendorRows, error: vendorErr } = await supabase.from("vendors").select("id, name, slug, city, area, category, status").in("id", vendorIds).eq("status", "active");
      if (vendorErr) throw new Error(vendorErr.message);
      const activeVendorMap = /* @__PURE__ */ new Map();
      for (const v of vendorRows || []) {
        const vid = typeof v.id === "string" ? v.id : "";
        if (vid) activeVendorMap.set(vid, v);
      }
      const publicReviews = rawReviews.map((r) => {
        const vid = typeof r.vendor_id === "string" ? r.vendor_id : "";
        const v = activeVendorMap.get(vid);
        if (!v) return null;
        return {
          id: String(r.id || ""),
          vendorId: vid,
          vendorName: String(v.name || ""),
          vendorSlug: String(v.slug || ""),
          vendorCity: String(v.city || ""),
          vendorArea: String(v.area || ""),
          vendorCategory: String(v.category || ""),
          author: String(r.author_name || "Verified Customer"),
          eventType: String(r.event_type || "Celebration"),
          rating: Number(r.rating || 5),
          comment: String(r.comment || ""),
          date: formatDateLabel(r.created_at)
        };
      }).filter((item) => Boolean(item && item.comment.trim())).slice(0, 12);
      res.json({ reviews: publicReviews });
    } catch (err) {
      handleApiError(res, err, "Failed to load recent reviews.");
    }
  });
  router.get("/reviews/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("reviews").select("*").order("created_at", { ascending: false }).limit(150);
      if (error) throw new Error(error.message);
      res.json({
        reviews: (data || []).map((r) => rowToAdminReview(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load all reviews.");
    }
  });
  router.post("/reviews", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("review-create-user", user.uid),
        15 * 60,
        10
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many reviews posted. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("review-create-ip", clientIp),
        15 * 60,
        20
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many reviews from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      assertCleanUserText(req.body?.comment, "Review comment");
      const vendorId = sanitizeId3(req.body?.vendorId);
      const reviewId = sanitizeId3(`rev-${vendorId.slice(0, 24)}-${Date.now()}`, "rev");
      const row = {
        id: reviewId,
        vendor_id: vendorId,
        author_id: user.uid,
        author_name: clampStr2(
          req.body?.authorName || user.name || user.email?.split("@")[0] || "Customer",
          1,
          80,
          "Customer"
        ),
        event_type: clampStr2(req.body?.eventType, 2, 60, "Event Booking"),
        rating: Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5))),
        comment: clampStr2(req.body?.comment, 5, 600, "Wonderful experience and service."),
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      const { error } = await supabase.from("reviews").insert(row);
      if (error) throw new Error(error.message);
      res.status(201).json({ ok: true, id: reviewId });
    } catch (err) {
      handleApiError(res, err, "Failed to submit review.");
    }
  });
  router.delete("/reviews/:reviewId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const reviewId = sanitizeId3(req.params.reviewId);
      const { data: existing } = await supabase.from("reviews").select("author_id, author_name, vendor_id").eq("id", reviewId).maybeSingle();
      if (!existing) return res.status(404).json({ error: "Review not found." });
      if (!admin && existing.author_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const { error } = await supabase.from("reviews").delete().eq("id", reviewId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "review_deleted",
          targetType: "review",
          targetId: reviewId,
          targetLabel: String(existing.author_name || reviewId),
          details: `vendorId=${String(existing.vendor_id || "")}`
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete review.");
    }
  });
  router.get("/event-requests/open", requireAuth, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("event_requests").select("*").eq("status", "open").neq("occasion", "Store Report").order("created_at", { ascending: false }).limit(100);
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load open event requests.");
    }
  });
  router.get("/event-requests/mine", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("event_requests").select("*").eq("customer_id", req.user.uid).neq("occasion", "Store Report").order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load your event requests.");
    }
  });
  router.get("/event-requests/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("event_requests").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw new Error(error.message);
      res.json({
        requests: (data || []).map((r) => rowToEventRequest(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load all event requests.");
    }
  });
  router.post("/event-requests", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("event-req-user", user.uid),
        15 * 60,
        10
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Too many event requests posted. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("event-req-ip", clientIp),
        15 * 60,
        20
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many requests from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`
        });
      }
      const input = req.body || {};
      assertCleanUserText(input.details, "Event details");
      const requestId = sanitizeId3(`req-${Date.now()}`, "req");
      const rawOccasion = clampStr2(input.occasion, 2, 60, "Celebration");
      const safeOccasion = rawOccasion.toLowerCase() === "store report" ? "Celebration" : rawOccasion;
      const categories = Array.isArray(input.categories) ? input.categories.map((c) => stripHtmlAndControl2(String(c)).slice(0, 80)).filter((c) => c && c.toLowerCase() !== "store report").slice(0, 4) : ["Bakers & Cakes"];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const row = {
        id: requestId,
        customer_id: user.uid,
        customer_name: clampStr2(
          String(input.customerName || user.name || user.email?.split("@")[0] || "Host").split(" ")[0],
          1,
          80,
          "Host"
        ),
        occasion: safeOccasion,
        categories: categories.length > 0 ? categories : ["Bakers & Cakes"],
        country: clampStr2(input.country, 2, 60, "India"),
        state: clampStr2(input.state, 2, 80, "Telangana"),
        city: clampStr2(input.city, 2, 80, "Hyderabad"),
        event_date: clampStr2(input.eventDate, 6, 30, "2026-12-20"),
        guests: Math.max(1, Math.min(1e5, Math.round(Number(input.guests) || 50))),
        budget_usd: Math.max(0, Math.min(5e5, Number(input.budgetUsd) || 0)),
        details: clampStr2(input.details, 5, 800, "Looking for quotes from local vendors."),
        status: "open",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { error } = await supabase.from("event_requests").insert(row);
      if (error) throw new Error(error.message);
      res.status(201).json({ id: requestId });
    } catch (err) {
      handleApiError(res, err, "Failed to post event request.");
    }
  });
  router.patch("/event-requests/:requestId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId3(req.params.requestId);
      const status = req.body?.status === "open" ? "open" : "closed";
      const { data: existing } = await supabase.from("event_requests").select("customer_id, status").eq("id", requestId).maybeSingle();
      if (!existing) return res.status(404).json({ error: "Event request not found." });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      if (!admin && status !== "closed") {
        return res.status(403).json({ error: "Only admins can reopen closed requests." });
      }
      const { error } = await supabase.from("event_requests").update({ status, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", requestId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "event_request_updated",
          targetType: "event_request",
          targetId: requestId,
          details: `status=${status}`
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to update event request.");
    }
  });
  router.delete("/event-requests/:requestId", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId3(req.params.requestId);
      const { data: existing } = await supabase.from("event_requests").select("customer_id, occasion").eq("id", requestId).maybeSingle();
      if (!existing) return res.status(404).json({ error: "Event request not found." });
      if (!admin && existing.customer_id !== user.uid) {
        return res.status(403).json({ error: "Permission denied." });
      }
      const { error } = await supabase.from("event_requests").delete().eq("id", requestId);
      if (error) throw new Error(error.message);
      if (admin) {
        await recordAdminAuditLog(supabase, user, {
          action: "event_request_deleted",
          targetType: "event_request",
          targetId: requestId,
          targetLabel: String(existing.occasion || requestId),
          details: "Event request permanently deleted"
        });
      }
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete event request.");
    }
  });
  router.get("/event-requests/:requestId/quotes", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const admin = isRootAdmin(user);
      const requestId = sanitizeId3(req.params.requestId);
      let query = supabase.from("event_quotes").select("*").eq("request_id", requestId).order("created_at", { ascending: false });
      if (!admin) {
        query = query.or(`request_customer_id.eq.${user.uid},vendor_owner_id.eq.${user.uid}`);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      res.json({ quotes: (data || []).map((r) => rowToEventQuote(r)) });
    } catch (err) {
      handleApiError(res, err, "Failed to load quotes.");
    }
  });
  router.post("/event-requests/:requestId/quotes", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const userRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("event-quote-user", user.uid),
        15 * 60,
        15
      );
      if (!userRl.allowed) {
        return res.status(429).json({
          error: `Too many quotes sent. Please try again in ${Math.ceil(userRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: userRl.retryAfterSeconds
        });
      }
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("event-quote-ip", clientIp),
        15 * 60,
        25
      );
      if (!ipRl.allowed) {
        return res.status(429).json({
          error: `Too many quotes sent from this network. Please try again in ${Math.ceil(ipRl.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: ipRl.retryAfterSeconds
        });
      }
      const requestId = sanitizeId3(req.params.requestId);
      const { data: parentReq } = await supabase.from("event_requests").select("id, customer_id, status, occasion").eq("id", requestId).maybeSingle();
      if (!parentReq || parentReq.status !== "open" || parentReq.occasion === "Store Report") {
        return res.status(400).json({ error: "This event request is no longer open." });
      }
      const vendorInput = req.body?.vendor || {};
      const vendorId = sanitizeId3(vendorInput.id || req.body?.vendorId || "");
      if (!vendorId) {
        return res.status(400).json({ error: "A valid vendorId is required to send a quote." });
      }
      const { data: vendorRow, error: vendorErr } = await supabase.from("vendors").select("id, owner_id, name, slug, whatsapp_number").eq("id", vendorId).maybeSingle();
      if (vendorErr) throw new Error(vendorErr.message);
      if (!vendorRow) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      if (String(vendorRow.owner_id || "") !== user.uid) {
        return res.status(403).json({ error: "You can only send quotes from a storefront you own." });
      }
      if (typeof req.body?.message === "string") {
        assertCleanUserText(req.body.message, "Quote message");
      }
      const storedVendorName = clampStr2(vendorRow.name, 2, 100, "Vendor");
      const storedVendorSlug = sanitizeSlug2(vendorRow.slug || storedVendorName);
      const storedVendorWhatsapp = sanitizeDigits(vendorRow.whatsapp_number);
      const quoteId = sanitizeId3(`q-${vendorId.slice(0, 24)}-${Date.now()}`, "q");
      const row = {
        id: quoteId,
        request_id: requestId,
        request_customer_id: String(parentReq.customer_id),
        vendor_owner_id: user.uid,
        vendor_id: String(vendorRow.id),
        vendor_name: storedVendorName,
        vendor_slug: storedVendorSlug,
        vendor_whatsapp: storedVendorWhatsapp,
        price_usd: Math.max(1, Math.min(5e5, Number(req.body?.priceUsd) || 1)),
        message: clampStr2(req.body?.message, 5, 600, "We would love to cater/decorate your event!"),
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      const { error } = await supabase.from("event_quotes").insert(row);
      if (error) throw new Error(error.message);
      res.status(201).json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to send quote.");
    }
  });
  router.get("/metrics/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("vendor_metrics").select("*").limit(500);
      if (error) throw new Error(error.message);
      res.json({
        metrics: (data || []).map((d) => ({
          vendorId: String(d.vendor_id),
          views: Number(d.views) || 0,
          whatsappClicks: Number(d.whatsapp_clicks) || 0,
          shares: Number(d.shares) || 0
        }))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load metrics.");
    }
  });
  router.get("/metrics/:vendorId", async (req, res) => {
    try {
      const supabase = getSupabase();
      const vendorId = sanitizeId3(req.params.vendorId);
      const { data } = await supabase.from("vendor_metrics").select("*").eq("vendor_id", vendorId).maybeSingle();
      res.json({
        metric: {
          vendorId,
          views: Number(data?.views) || 0,
          whatsappClicks: Number(data?.whatsapp_clicks) || 0,
          shares: Number(data?.shares) || 0
        }
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load vendor metric.");
    }
  });
  router.post("/metrics/:vendorId/increment", async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("metrics-inc", clientIp),
        10 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({
          error: "Rate limit exceeded for metric updates.",
          retryAfterSeconds: rl.retryAfterSeconds
        });
      }
      const vendorId = sanitizeId3(req.params.vendorId);
      const field = req.body?.field;
      if (field !== "views" && field !== "whatsappClicks" && field !== "shares") {
        return res.status(400).json({ error: "Invalid metric field." });
      }
      const { data: vendorRow } = await supabase.from("vendors").select("id").eq("id", vendorId).maybeSingle();
      if (!vendorRow) {
        return res.status(404).json({ error: "Storefront not found." });
      }
      const { data: existing } = await supabase.from("vendor_metrics").select("views, whatsapp_clicks, shares").eq("vendor_id", vendorId).maybeSingle();
      const nextViews = (Number(existing?.views) || 0) + (field === "views" ? 1 : 0);
      const nextWa = (Number(existing?.whatsapp_clicks) || 0) + (field === "whatsappClicks" ? 1 : 0);
      const nextShares = (Number(existing?.shares) || 0) + (field === "shares" ? 1 : 0);
      await supabase.from("vendor_metrics").upsert(
        {
          vendor_id: vendorId,
          views: nextViews,
          whatsapp_clicks: nextWa,
          shares: nextShares,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        },
        { onConflict: "vendor_id" }
      );
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });
  const DEFAULT_COMMISSION_POLICY = "No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.";
  function parseCommissionNumericRow(rawJson) {
    const fallback = {
      freeCommissionPercent: 0,
      businessCommissionPercent: 0,
      payoutDelayDays: 0
    };
    if (typeof rawJson !== "string" || !rawJson.trim()) return fallback;
    try {
      const parsed = JSON.parse(rawJson);
      const toSafeNum = (val) => {
        const n = Number(val);
        if (!Number.isFinite(n) || n < 0 || n > 30) return 0;
        return Math.round(n * 100) / 100;
      };
      return {
        freeCommissionPercent: toSafeNum(parsed.freeCommissionPercent),
        businessCommissionPercent: toSafeNum(parsed.businessCommissionPercent),
        payoutDelayDays: toSafeNum(parsed.payoutDelayDays)
      };
    } catch {
      return fallback;
    }
  }
  function validateCommissionNumberField(raw, fieldLabel) {
    if (raw === void 0 || raw === null || raw === "") {
      return { ok: true, value: 0 };
    }
    const str = String(raw).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      return {
        ok: false,
        error: `${fieldLabel} must be a number between 0 and 30 with at most 2 decimal places.`
      };
    }
    const n = Number(str);
    if (!Number.isFinite(n) || n < 0 || n > 30) {
      return {
        ok: false,
        error: `${fieldLabel} must be between 0 and 30 (at most 2 decimal places).`
      };
    }
    return { ok: true, value: Math.round(n * 100) / 100 };
  }
  router.get("/site-settings", async (req, res) => {
    try {
      const supabase = getSupabase();
      let isAdminCaller = false;
      try {
        const rawHeader = req.headers.authorization;
        const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
        if (header && header.startsWith("Bearer ")) {
          const decoded = await verifyFirebaseIdToken(header.slice("Bearer ".length).trim());
          isAdminCaller = isRootAdmin(decoded);
        }
      } catch {
        isAdminCaller = false;
      }
      const { data: rows } = await supabase.from("site_settings").select("*").in("id", ["global", "contact_info", "payment_controls", "commission_controls", "lead_controls"]);
      const list = rows || [];
      const data = list.find((r) => r.id === "global");
      const contactRow = list.find((r) => r.id === "contact_info");
      const paymentRow = list.find((r) => r.id === "payment_controls");
      const commissionRow = list.find((r) => r.id === "commission_controls");
      const leadRow = list.find((r) => r.id === "lead_controls");
      if (!data && !contactRow && !paymentRow && !commissionRow && !leadRow) return res.json({ settings: null });
      const commissionNums = parseCommissionNumericRow(commissionRow?.site_keywords);
      const leadCfg = parseLeadSettingsRow(leadRow);
      const commissionPolicyText = commissionRow && typeof commissionRow.site_description === "string" && commissionRow.site_description.trim() ? commissionRow.site_description.trim() : DEFAULT_COMMISSION_POLICY;
      let grievanceOfficerName = "";
      let grievanceOfficerAddress = "";
      if (contactRow && typeof contactRow.site_keywords === "string" && contactRow.site_keywords.trim()) {
        try {
          const parsed = JSON.parse(contactRow.site_keywords);
          if (typeof parsed.grievanceOfficerName === "string") {
            grievanceOfficerName = parsed.grievanceOfficerName.trim();
          }
          if (typeof parsed.grievanceOfficerAddress === "string") {
            grievanceOfficerAddress = parsed.grievanceOfficerAddress.trim();
          }
        } catch {
        }
      }
      if (isAdminCaller) {
        res.setHeader?.("Cache-Control", "no-store");
      }
      res.json({
        settings: {
          requireVendorApproval: Boolean(data?.require_vendor_approval),
          snowfallEnabled: data ? Boolean(data.snowfall_enabled) : true,
          promoEnabled: Boolean(data?.promo_enabled),
          promoText: String(data?.promo_text || ""),
          promoCtaLabel: String(data?.promo_cta_label || ""),
          siteTitle: String(data?.site_title || ""),
          siteDescription: String(data?.site_description || ""),
          siteKeywords: String(data?.site_keywords || ""),
          razorpayLive: Boolean(paymentRow?.promo_enabled),
          ...paymentRow && typeof paymentRow.site_title === "string" && paymentRow.site_title.trim() ? { manualUpiId: paymentRow.site_title.trim() } : {},
          ...paymentRow && typeof paymentRow.site_description === "string" && paymentRow.site_description.trim() ? { manualUpiMerchantName: paymentRow.site_description.trim() } : {},
          ...paymentRow && typeof paymentRow.promo_text === "string" && paymentRow.promo_text.trim() ? { manualUpiQrUrl: paymentRow.promo_text.trim() } : { manualUpiQrUrl: "" },
          ...contactRow && typeof contactRow.site_title === "string" && contactRow.site_title.trim() ? { contactEmail: contactRow.site_title.trim() } : {},
          ...contactRow && typeof contactRow.site_description === "string" && contactRow.site_description.trim() ? { contactPhone: contactRow.site_description.trim() } : {},
          ...grievanceOfficerName ? { grievanceOfficerName } : {},
          ...grievanceOfficerAddress ? { grievanceOfficerAddress } : {},
          commissionPolicyText,
          leadModeMasterEnabled: leadCfg.leadModeMasterEnabled,
          leadUnlockMode: leadCfg.leadUnlockMode,
          leadDashboardUrl: leadCfg.leadDashboardUrl,
          leadRetentionDays: leadCfg.leadRetentionDays,
          ...isAdminCaller ? {
            freeCommissionPercent: commissionNums.freeCommissionPercent,
            businessCommissionPercent: commissionNums.businessCommissionPercent,
            payoutDelayDays: commissionNums.payoutDelayDays,
            onlineCheckoutCommissionMode: Boolean(commissionRow?.promo_enabled),
            leadReminderTemplate: leadCfg.leadReminderTemplate,
            updatedBy: typeof data?.updated_by === "string" ? data.updated_by : void 0
          } : {}
        }
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load site settings.");
    }
  });
  router.put("/site-settings", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const s = req.body || {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (typeof s.contactEmail === "string" && s.contactEmail.trim()) {
        if (!SAFE_EMAIL_RE.test(s.contactEmail.trim())) {
          return res.status(400).json({ error: "Please enter a valid support email address." });
        }
      }
      if (typeof s.manualUpiId === "string" && s.manualUpiId.trim()) {
        if (!SAFE_UPI_RE.test(s.manualUpiId.trim())) {
          return res.status(400).json({
            error: "Manual UPI ID must be in valid handle@bank format (e.g. findmybites@okaxis)."
          });
        }
      }
      if (typeof s.manualUpiQrUrl === "string" && s.manualUpiQrUrl.trim()) {
        const rawQrCheck = s.manualUpiQrUrl.trim();
        if (!rawQrCheck.startsWith("data:image/") && !/^https:\/\//i.test(rawQrCheck)) {
          return res.status(400).json({
            error: "UPI QR URL must be an HTTPS link or an uploaded image."
          });
        }
      }
      const hasCommissionPayload = typeof s.commissionPolicyText === "string" || s.freeCommissionPercent !== void 0 || s.businessCommissionPercent !== void 0 || s.payoutDelayDays !== void 0 || typeof s.onlineCheckoutCommissionMode === "boolean";
      let validatedFreeComm = 0;
      let validatedBizComm = 0;
      let validatedPayoutDelay = 0;
      let validatedPolicyText = DEFAULT_COMMISSION_POLICY;
      let validatedCommissionMode = false;
      if (hasCommissionPayload) {
        const freeCheck = validateCommissionNumberField(
          s.freeCommissionPercent,
          "Free plan commission (%)"
        );
        if (!freeCheck.ok) return res.status(400).json({ error: freeCheck.error });
        const bizCheck = validateCommissionNumberField(
          s.businessCommissionPercent,
          "Business plan commission (%)"
        );
        if (!bizCheck.ok) return res.status(400).json({ error: bizCheck.error });
        const delayCheck = validateCommissionNumberField(
          s.payoutDelayDays,
          "Payout delay (days)"
        );
        if (!delayCheck.ok) return res.status(400).json({ error: delayCheck.error });
        validatedFreeComm = freeCheck.value;
        validatedBizComm = bizCheck.value;
        validatedPayoutDelay = delayCheck.value;
        validatedPolicyText = clampStr2(
          s.commissionPolicyText,
          10,
          300,
          DEFAULT_COMMISSION_POLICY
        );
        validatedCommissionMode = Boolean(s.onlineCheckoutCommissionMode);
      }
      const row = {
        id: "global",
        require_vendor_approval: Boolean(s.requireVendorApproval),
        snowfall_enabled: Boolean(s.snowfallEnabled),
        promo_enabled: Boolean(s.promoEnabled),
        promo_text: clampStr2(s.promoText, 0, 200, ""),
        promo_cta_label: clampStr2(s.promoCtaLabel, 0, 60, ""),
        site_title: clampStr2(s.siteTitle, 5, 120, "FindMyBites x PimpMyParty"),
        site_description: clampStr2(s.siteDescription, 10, 240, "Local food and event marketplace"),
        site_keywords: clampStr2(s.siteKeywords, 0, 400, ""),
        updated_by: req.user.uid,
        updated_at: nowIso
      };
      const { error } = await supabase.from("site_settings").upsert(row, { onConflict: "id" });
      if (error) throw new Error(error.message);
      if (typeof s.contactEmail === "string" || typeof s.contactPhone === "string" || typeof s.grievanceOfficerName === "string" || typeof s.grievanceOfficerAddress === "string") {
        const contactEmail = clampStr2(s.contactEmail, 3, 120, "hello@findmybites.com");
        const contactPhone = clampStr2(s.contactPhone, 5, 40, "+91 90526 81374");
        const grievanceOfficerName = clampStr2(s.grievanceOfficerName, 0, 120, "");
        const grievanceOfficerAddress = clampStr2(s.grievanceOfficerAddress, 0, 300, "");
        const grievanceJson = grievanceOfficerName || grievanceOfficerAddress ? JSON.stringify({
          grievanceOfficerName,
          grievanceOfficerAddress
        }) : "";
        const { error: contactErr } = await supabase.from("site_settings").upsert(
          {
            id: "contact_info",
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: false,
            promo_text: "",
            promo_cta_label: "",
            site_title: contactEmail,
            site_description: contactPhone,
            site_keywords: grievanceJson,
            updated_by: req.user.uid,
            updated_at: nowIso
          },
          { onConflict: "id" }
        );
        if (contactErr) throw new Error(contactErr.message);
      }
      if (typeof s.razorpayLive === "boolean" || typeof s.manualUpiId === "string" || typeof s.manualUpiMerchantName === "string" || typeof s.manualUpiQrUrl === "string") {
        let manualUpiQrUrl = "";
        if (typeof s.manualUpiQrUrl === "string" && s.manualUpiQrUrl.trim()) {
          const rawQr = s.manualUpiQrUrl.trim();
          if (rawQr.startsWith("data:image/")) {
            const uploaded = await uploadDataUrlIfNeeded(supabase, rawQr, "site-settings/upi-qr");
            manualUpiQrUrl = uploaded || "";
          } else if (/^https:\/\//i.test(rawQr)) {
            manualUpiQrUrl = rawQr.slice(0, 500);
          }
        }
        const manualUpiId = clampStr2(s.manualUpiId, 0, 120, "findmybites@upi");
        const manualUpiMerchantName = clampStr2(s.manualUpiMerchantName, 0, 80, "FindMyBites");
        const { error: paymentErr } = await supabase.from("site_settings").upsert(
          {
            id: "payment_controls",
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: Boolean(s.razorpayLive),
            promo_text: manualUpiQrUrl,
            promo_cta_label: "",
            site_title: manualUpiId,
            site_description: manualUpiMerchantName,
            site_keywords: "",
            updated_by: req.user.uid,
            updated_at: nowIso
          },
          { onConflict: "id" }
        );
        if (paymentErr) throw new Error(paymentErr.message);
      }
      if (hasCommissionPayload) {
        const { data: prevCommRow } = await supabase.from("site_settings").select("site_description, site_keywords, promo_enabled").eq("id", "commission_controls").maybeSingle();
        const prevNums = parseCommissionNumericRow(prevCommRow?.site_keywords);
        const prevPolicy = typeof prevCommRow?.site_description === "string" && prevCommRow.site_description.trim() ? prevCommRow.site_description.trim() : DEFAULT_COMMISSION_POLICY;
        const prevMode = Boolean(prevCommRow?.promo_enabled);
        const { error: commErr } = await supabase.from("site_settings").upsert(
          {
            id: "commission_controls",
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: validatedCommissionMode,
            promo_text: "",
            promo_cta_label: "",
            site_title: "commission_controls",
            site_description: validatedPolicyText,
            site_keywords: JSON.stringify({
              freeCommissionPercent: validatedFreeComm,
              businessCommissionPercent: validatedBizComm,
              payoutDelayDays: validatedPayoutDelay
            }),
            updated_by: req.user.uid,
            updated_at: nowIso
          },
          { onConflict: "id" }
        );
        if (commErr) throw new Error(commErr.message);
        const diffs = [];
        if (prevNums.freeCommissionPercent !== validatedFreeComm) {
          diffs.push(`free%=${prevNums.freeCommissionPercent}->${validatedFreeComm}`);
        }
        if (prevNums.businessCommissionPercent !== validatedBizComm) {
          diffs.push(`business%=${prevNums.businessCommissionPercent}->${validatedBizComm}`);
        }
        if (prevNums.payoutDelayDays !== validatedPayoutDelay) {
          diffs.push(`payoutDelayDays=${prevNums.payoutDelayDays}->${validatedPayoutDelay}`);
        }
        if (prevMode !== validatedCommissionMode) {
          diffs.push(`commissionMode=${prevMode}->${validatedCommissionMode}`);
        }
        if (prevPolicy !== validatedPolicyText) {
          diffs.push(`policyTextUpdated`);
        }
        if (diffs.length > 0 || !prevCommRow) {
          await recordAdminAuditLog(supabase, req.user, {
            action: "commission_settings_updated",
            targetType: "site_settings",
            targetId: "commission_controls",
            targetLabel: "Commission Controls",
            details: diffs.length > 0 ? diffs.join(" \xB7 ") : `free%=${validatedFreeComm} \xB7 business%=${validatedBizComm} \xB7 payoutDelayDays=${validatedPayoutDelay} \xB7 commissionMode=${validatedCommissionMode}`
          });
        }
      }
      const hasLeadPayload = typeof s.leadModeMasterEnabled === "boolean" || typeof s.leadUnlockMode === "string" || typeof s.leadReminderTemplate === "string" || typeof s.leadDashboardUrl === "string" || s.leadRetentionDays !== void 0;
      if (hasLeadPayload) {
        const rawUnlock = typeof s.leadUnlockMode === "string" ? s.leadUnlockMode.trim() : "free_for_all";
        const validUnlock = rawUnlock === "business_only" || rawUnlock === "paid" ? rawUnlock : "free_for_all";
        const retentionRaw = Math.round(Number(s.leadRetentionDays ?? DEFAULT_LEAD_RETENTION_DAYS));
        if (!Number.isFinite(retentionRaw) || retentionRaw < 7 || retentionRaw > 3650) {
          return res.status(400).json({
            error: "Lead data retention days must be a whole number between 7 and 3650."
          });
        }
        const safeDashUrl = sanitizeSafeHttpUrl(s.leadDashboardUrl) || DEFAULT_LEAD_DASHBOARD_URL;
        const safeReminder = clampStr2(
          s.leadReminderTemplate,
          10,
          600,
          DEFAULT_LEAD_REMINDER_TEMPLATE
        );
        const masterOn = s.leadModeMasterEnabled !== false;
        const { error: leadErr } = await supabase.from("site_settings").upsert(
          {
            id: "lead_controls",
            require_vendor_approval: false,
            snowfall_enabled: false,
            promo_enabled: masterOn,
            promo_text: safeDashUrl.slice(0, 300),
            promo_cta_label: "",
            site_title: validUnlock,
            site_description: safeReminder,
            site_keywords: JSON.stringify({ leadRetentionDays: retentionRaw }),
            updated_by: req.user.uid,
            updated_at: nowIso
          },
          { onConflict: "id" }
        );
        if (leadErr) throw new Error(leadErr.message);
        await recordAdminAuditLog(supabase, req.user, {
          action: "lead_settings_updated",
          targetType: "site_settings",
          targetId: "lead_controls",
          targetLabel: "Lead Controls",
          details: `master=${masterOn} \xB7 unlockMode=${validUnlock} \xB7 retentionDays=${retentionRaw}`
        });
      }
      await recordAdminAuditLog(supabase, req.user, {
        action: "site_settings_updated",
        targetType: "site_settings",
        targetId: "global",
        targetLabel: "Site Controls",
        details: `razorpayLive=${Boolean(s.razorpayLive)} \xB7 requireApproval=${Boolean(s.requireVendorApproval)} \xB7 promo=${Boolean(s.promoEnabled)}${hasCommissionPayload ? ` \xB7 freeComm=${validatedFreeComm}% \xB7 bizComm=${validatedBizComm}% \xB7 payoutDelay=${validatedPayoutDelay}d \xB7 commissionMode=${validatedCommissionMode}` : ""}`
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to save site settings.");
    }
  });
  router.get("/christmas-dishes", async (_req, res) => {
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.from("christmas_dishes").select("*").order("sort_order", { ascending: true }).limit(200);
      if (error) throw new Error(error.message);
      res.json({
        dishes: (data || []).map((r) => rowToChristmasDish(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load Christmas menu dishes.");
    }
  });
  router.put("/christmas-dishes/:dishId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const dishId = sanitizeId3(req.params.dishId, "xmas-dish");
      const d = req.body || {};
      const imageUrl = d.image ? await uploadDataUrlIfNeeded(supabase, d.image, `christmas/${dishId}`) : null;
      const validPresets = /* @__PURE__ */ new Set(["christmas-veg", "christmas-non-veg", "cocktail-snacks"]);
      const presets = Array.isArray(d.presets) ? Array.from(
        new Set(
          d.presets.filter(
            (p) => typeof p === "string" && validPresets.has(p)
          )
        )
      ).slice(0, 3) : [];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const row = {
        id: dishId,
        name: clampStr2(d.name, 2, 120, "Christmas Special Dish"),
        category: clampStr2(d.category, 2, 40, "christmas-specials"),
        food_type: d.foodType === "non-veg" ? "non-veg" : "veg",
        price_inr_per_guest: Math.max(1, Math.min(5e4, Math.round(Number(d.priceInrPerGuest) || 99))),
        portion: clampStr2(d.portion, 1, 60, "1 serving"),
        description: typeof d.description === "string" ? d.description.trim().slice(0, 400) : "",
        image: imageUrl || null,
        popular: Boolean(d.popular),
        presets,
        active: d.active !== false,
        sort_order: typeof d.sortOrder === "number" && Number.isFinite(d.sortOrder) ? Math.max(0, Math.min(1e4, Math.round(d.sortOrder))) : 50,
        updated_by: req.user.uid,
        updated_at: nowIso
      };
      const { data, error } = await supabase.from("christmas_dishes").upsert(row, { onConflict: "id" }).select("*").single();
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(supabase, req.user, {
        action: "christmas_dish_saved",
        targetType: "christmas_dish",
        targetId: dishId,
        targetLabel: row.name,
        details: `\u20B9${row.price_inr_per_guest}/guest \xB7 active=${row.active}`
      });
      res.json({ dish: rowToChristmasDish(data) });
    } catch (err) {
      handleApiError(res, err, "Failed to save Christmas dish.");
    }
  });
  router.delete("/christmas-dishes/:dishId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const dishId = sanitizeId3(req.params.dishId);
      const { error } = await supabase.from("christmas_dishes").delete().eq("id", dishId);
      if (error) throw new Error(error.message);
      await recordAdminAuditLog(supabase, req.user, {
        action: "christmas_dish_deleted",
        targetType: "christmas_dish",
        targetId: dishId
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete Christmas dish.");
    }
  });
  router.get("/concierge/admin", requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabase();
      const [transfersRes, claimsRes] = await Promise.all([
        supabase.from("admin_transfers").select("*").order("created_at", { ascending: false }),
        supabase.from("store_claims").select("*").order("created_at", { ascending: false })
      ]);
      if (transfersRes.error) throw new Error(transfersRes.error.message);
      if (claimsRes.error) throw new Error(claimsRes.error.message);
      const claimRows = claimsRes.data || [];
      const claimsByClaimId = /* @__PURE__ */ new Map();
      for (const c of claimRows) {
        const id = String(c.claim_id || "");
        if (id) claimsByClaimId.set(id, c);
      }
      res.json({
        transfers: (transfersRes.data || []).map((r) => {
          const row = r;
          return rowToAdminTransfer(row, claimsByClaimId.get(String(row.claim_id || "")));
        }),
        claims: claimRows.map((r) => rowToStoreClaim(r))
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load store transfers.");
    }
  });
  router.post("/concierge/create-store", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const createRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("concierge-create", user.uid),
        60 * 60,
        30
      );
      if (!createRl.allowed) {
        res.setHeader?.("Retry-After", String(createRl.retryAfterSeconds));
        return res.status(429).json({
          error: "Too many stores created in the last hour. Please pause and try again shortly."
        });
      }
      const {
        vendor,
        targetPhone,
        passcode,
        claimId,
        confirmGrantBusiness,
        confirmDuplicatePhone
      } = req.body;
      if (!vendor || typeof vendor !== "object") {
        return res.status(400).json({ error: "Vendor details are required." });
      }
      const resolvedCountry = clampStr2(vendor.country, 2, 60, "India");
      const cleanPhone = validateAndNormalizePhone(targetPhone, resolvedCountry);
      const cleanPasscode = String(passcode || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
      if (cleanPasscode.replace(/-/g, "").length < 6) {
        return res.status(400).json({ error: "Secret key must be at least 6 characters." });
      }
      const safeClaimId = String(claimId || "").toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: "Invalid claim token." });
      }
      assertCleanUserText(vendor.name, "Business name");
      assertCleanUserText(vendor.tagline, "Headline");
      assertCleanUserText(vendor.description, "Description");
      assertCleanUserText(vendor.promoBanner, "Promo banner");
      assertCleanUserText(vendor.christmasOffer, "Seasonal offer");
      const resolvedPlanTier = vendor.planTier === "pro" || vendor.planTier === "business" ? vendor.planTier : "free";
      const isPaidPlan = resolvedPlanTier === "business" || resolvedPlanTier === "pro";
      if (isPaidPlan && confirmGrantBusiness !== true) {
        return res.status(400).json({
          error: "Please tick the Business Plan confirmation checkbox before granting a paid plan without Razorpay billing."
        });
      }
      if (!isPaidPlan && Array.isArray(vendor.products) && vendor.products.length > FREE_PLAN_MAX_PRODUCTS) {
        return res.status(400).json({
          error: `Free Plan stores can list up to ${FREE_PLAN_MAX_PRODUCTS} products. Remove extra items or grant Business Plan.`
        });
      }
      const rawOrderingConfig = vendor.orderingConfig && typeof vendor.orderingConfig === "object" ? { ...vendor.orderingConfig } : void 0;
      let hasFssai = false;
      if (rawOrderingConfig && typeof rawOrderingConfig.fssaiNumber === "string") {
        const cleanedFssai = rawOrderingConfig.fssaiNumber.replace(/[\s-]+/g, "");
        if (cleanedFssai) {
          if (!/^\d{14}$/.test(cleanedFssai)) {
            return res.status(400).json({
              error: "FSSAI license number must be exactly 14 digits."
            });
          }
          rawOrderingConfig.fssaiNumber = cleanedFssai;
          hasFssai = true;
        } else {
          delete rawOrderingConfig.fssaiNumber;
        }
      }
      if (rawOrderingConfig) {
        delete rawOrderingConfig.phoneVerified;
      }
      if (confirmDuplicatePhone !== true) {
        const suffix10 = cleanPhone.slice(-10);
        const { data: dupRows } = await supabase.from("vendors").select("id, name, slug, whatsapp_number, status").or(`whatsapp_number.eq.${cleanPhone},whatsapp_number.eq.${suffix10}`).limit(1);
        const dup = Array.isArray(dupRows) && dupRows.length > 0 ? dupRows[0] : null;
        if (dup) {
          return res.status(409).json({
            error: `A store named "${String(dup.name || "Existing Store")}" already uses this WhatsApp number.`,
            code: "DUPLICATE_PHONE",
            existingVendorName: String(dup.name || "Existing Store"),
            existingVendorSlug: String(dup.slug || "")
          });
        }
      }
      await enforceImageUploadRateLimit(
        supabase,
        user.uid,
        extractClientIp(req.headers, req.ip),
        countInlineDataUrls(vendor)
      );
      let vendorId = sanitizeId3(
        vendor.id || `${sanitizeSlug2(vendor.slug || vendor.name)}-${Date.now().toString().slice(-4)}`,
        "vendor"
      );
      const { data: existingConciergeId } = await supabase.from("vendors").select("id").eq("id", vendorId).maybeSingle();
      if (existingConciergeId) {
        vendorId = sanitizeId3(
          `${vendorId.slice(0, 96)}-${crypto6.randomBytes(3).toString("hex")}`,
          "vendor"
        );
      }
      const slug = await ensureUniqueVendorSlug(supabase, vendor.slug || vendor.name);
      const name = clampStr2(vendor.name, 2, 100, "Partner Storefront");
      const phoneLast4 = cleanPhone.slice(-4).padStart(4, "0");
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const rawConciergeImg = typeof vendor.image === "string" && vendor.image.trim() !== "/src/assets/images/cat-bakers.png" ? vendor.image : DEFAULT_FALLBACK_IMAGE;
      const image = await uploadDataUrlIfNeeded(supabase, rawConciergeImg, `vendors/${vendorId}/cover`) || DEFAULT_FALLBACK_IMAGE;
      const logo = vendor.logo ? await uploadDataUrlIfNeeded(supabase, vendor.logo, `vendors/${vendorId}/logo`) : null;
      const products = await normalizeProductsForStorage(
        supabase,
        vendorId,
        vendor.products,
        isPaidPlan ? 300 : FREE_PLAN_MAX_PRODUCTS
      );
      const resolvedCategory = clampStr2(vendor.category, 2, 80, "Bakers & Cakes");
      const vendorRow = {
        id: vendorId,
        owner_id: user.uid,
        slug,
        name,
        marketplace: vendor.marketplace === "party" ? "party" : "food",
        category: resolvedCategory,
        country: resolvedCountry,
        state: clampStr2(vendor.state, 1, 80, "Telangana"),
        city: clampStr2(vendor.city, 2, 80, "Hyderabad"),
        area: clampStr2(vendor.area || vendor.city, 1, 100, String(vendor.city || "Hyderabad")),
        lat: Math.max(-90, Math.min(90, Number(vendor.lat) || 17.385)),
        lng: Math.max(-180, Math.min(180, Number(vendor.lng) || 78.4867)),
        whatsapp_number: cleanPhone,
        plan_tier: resolvedPlanTier,
        // Admin-granted Business plans do not have Razorpay AutoPay active
        monthly_auto_pay: false,
        price_tier: typeof vendor.priceTier === "string" ? vendor.priceTier : "$$",
        starting_price_usd: Math.max(0, Math.min(1e5, Number(vendor.startingPriceUsd) || 0)),
        rating: 0,
        review_count: 0,
        response_time: clampStr2(
          vendor.responseTime || "Replies within 15 mins on WhatsApp",
          2,
          80,
          "Replies within 15 mins on WhatsApp"
        ),
        // Never mark unclaimed admin-created stores as Verified publicly before the owner claims
        verified: false,
        status: "active",
        tagline: clampStr2(vendor.tagline, 1, 200, "Artisan cakes & custom local orders"),
        description: clampStr2(
          vendor.description || vendor.tagline,
          1,
          1500,
          "Freshly handcrafted local cakes, desserts and custom event orders."
        ),
        promo_banner: typeof vendor.promoBanner === "string" && vendor.promoBanner.trim() ? stripHtmlAndControl2(vendor.promoBanner).slice(0, 140) : null,
        christmas_special: Boolean(vendor.christmasSpecial),
        christmas_offer: typeof vendor.christmasOffer === "string" && vendor.christmasOffer.trim() ? stripHtmlAndControl2(vendor.christmasOffer).slice(0, 160) : null,
        service_areas: Array.isArray(vendor.serviceAreas) ? vendor.serviceAreas.map((s) => stripHtmlAndControl2(String(s)).slice(0, 100)).filter(Boolean).slice(0, 10) : [clampStr2(vendor.city, 2, 80, "Hyderabad")],
        all_states_coverage: Boolean(vendor.allStatesCoverage),
        service_states: Array.isArray(vendor.serviceStates) ? vendor.serviceStates.map((s) => stripHtmlAndControl2(String(s)).slice(0, 80)).filter(Boolean).slice(0, 40) : [],
        specialties: Array.isArray(vendor.specialties) ? vendor.specialties.map((s) => stripHtmlAndControl2(String(s)).slice(0, 100)).filter(Boolean).slice(0, 10) : [resolvedCategory],
        image,
        logo,
        products,
        custom_builder_enabled: isPaidPlan && Boolean(vendor.customBuilderEnabled),
        custom_builder_mode: isPaidPlan && (vendor.customBuilderMode === "snackbox" || vendor.customBuilderMode === "mealbox" || vendor.customBuilderMode === "catering") ? vendor.customBuilderMode : null,
        custom_builder_min_qty: isPaidPlan && vendor.customBuilderMinQty !== void 0 ? Math.max(1, Math.min(5e3, Math.round(Number(vendor.customBuilderMinQty) || 10))) : null,
        custom_builder_packaging_usd: isPaidPlan && vendor.customBuilderPackagingUsd !== void 0 ? Math.max(0, Math.min(500, Number(vendor.customBuilderPackagingUsd) || 0)) : null,
        bio_handle: sanitizeBioHandle(vendor.bioHandle),
        bio_theme: vendor.bioTheme === "saffron" || vendor.bioTheme === "midnight" || vendor.bioTheme === "party" || vendor.bioTheme === "cream" ? vendor.bioTheme : null,
        instagram_handle: typeof vendor.instagramHandle === "string" && vendor.instagramHandle.trim() ? stripHtmlAndControl2(vendor.instagramHandle).slice(0, 80) : null,
        custom_links: buildStoredCustomLinks(
          [],
          vendor.customLinks,
          vendor.googleMapsUrl,
          vendor.googleReviewUrl,
          rawOrderingConfig,
          vendor.extraCategories,
          resolvedCategory,
          true,
          isPaidPlan
        ),
        claim_status: "pending",
        created_at: nowIso,
        updated_at: nowIso
      };
      const { data: savedVendor, error: vErr } = await supabase.from("vendors").insert(vendorRow).select("*").single();
      if (vErr) throw new Error(vErr.message);
      const expiresAtIso = new Date(Date.now() + CLAIM_EXPIRY_MS).toISOString();
      const { error: cErr } = await supabase.from("store_claims").upsert(
        {
          claim_id: safeClaimId,
          vendor_id: vendorId,
          vendor_slug: slug,
          vendor_name: name,
          phone_last4: phoneLast4,
          status: "pending",
          created_by: user.uid,
          created_at: nowIso,
          updated_at: nowIso,
          expires_at: expiresAtIso
        },
        { onConflict: "claim_id" }
      );
      if (cErr) throw new Error(cErr.message);
      const transferRow = {
        vendor_id: vendorId,
        vendor_name: name,
        vendor_slug: slug,
        target_phone: cleanPhone,
        passcode: cleanPasscode,
        claim_id: safeClaimId,
        status: "pending",
        created_by: user.uid,
        created_at: nowIso,
        updated_at: nowIso
      };
      const { data: savedTransfer, error: tErr } = await supabase.from("admin_transfers").upsert(transferRow, { onConflict: "vendor_id" }).select("*").single();
      if (tErr) throw new Error(tErr.message);
      await recordAdminAuditLog(supabase, user, {
        action: isPaidPlan ? "concierge_store_created_business_grant" : "concierge_store_created",
        targetType: "vendor",
        targetId: vendorId,
        targetLabel: name,
        details: `plan=${resolvedPlanTier} \xB7 verified=false \xB7 fssai=${hasFssai} \xB7 phoneLast4=${phoneLast4} \xB7 expiresAt=${expiresAtIso}${confirmDuplicatePhone ? " \xB7 duplicatePhoneConfirmed=true" : ""}`
      });
      res.status(201).json({
        vendor: rowToVendor(savedVendor),
        transfer: rowToAdminTransfer(savedTransfer, {
          expires_at: expiresAtIso
        })
      });
    } catch (err) {
      handleApiError(res, err, "Failed to create concierge store transfer.");
    }
  });
  router.post("/concierge/issue-transfer", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const issueRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("concierge-issue", user.uid),
        60 * 60,
        40
      );
      if (!issueRl.allowed) {
        res.setHeader?.("Retry-After", String(issueRl.retryAfterSeconds));
        return res.status(429).json({ error: "Too many passcode operations in the last hour. Please pause and retry." });
      }
      const body = req.body;
      const vendorId = String(body.vendorId || "");
      const vendorName = String(body.vendorName || "");
      const vendorSlug = String(body.vendorSlug || "");
      const targetPhone = String(body.targetPhone || "");
      const passcode = String(body.passcode || "");
      const claimId = String(body.claimId || "");
      const previousClaimId = String(body.previousClaimId || "");
      const forceRegenerate = body.forceRegenerate === true;
      const safeVendorId = sanitizeId3(vendorId);
      const { data: vendorRowMeta } = await supabase.from("vendors").select("country").eq("id", safeVendorId).maybeSingle();
      const vendorCountry = vendorRowMeta && typeof vendorRowMeta.country === "string" && vendorRowMeta.country ? vendorRowMeta.country : "India";
      const cleanPhone = validateAndNormalizePhone(targetPhone, vendorCountry);
      const cleanPasscode = passcode.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
      if (cleanPasscode.length < 6) {
        return res.status(400).json({ error: "Passcode must be at least 6 characters." });
      }
      const safeClaimId = claimId.toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(safeClaimId)) {
        return res.status(400).json({ error: "Invalid claim token." });
      }
      const { data: existingTransfer } = await supabase.from("admin_transfers").select("*").eq("vendor_id", safeVendorId).maybeSingle();
      let existingClaimExpired = false;
      const existingClaimId = existingTransfer && typeof existingTransfer.claim_id === "string" ? existingTransfer.claim_id.toLowerCase() : "";
      if (existingClaimId && /^[a-f0-9]{64}$/.test(existingClaimId)) {
        const { data: existingClaimRow } = await supabase.from("store_claims").select("status, expires_at").eq("claim_id", existingClaimId).maybeSingle();
        if (existingClaimRow && (existingClaimRow.status === "revoked" || isClaimExpired(existingClaimRow))) {
          existingClaimExpired = true;
        }
      }
      if (!forceRegenerate && !existingClaimExpired && existingTransfer && existingTransfer.status === "pending") {
        const rawIssued = typeof existingTransfer.updated_at === "string" && existingTransfer.updated_at ? existingTransfer.updated_at : typeof existingTransfer.created_at === "string" ? existingTransfer.created_at : "";
        const issuedMs = rawIssued ? Date.parse(rawIssued) : NaN;
        if (Number.isFinite(issuedMs)) {
          const unlockMs = issuedMs + PASSCODE_LOCK_MS;
          if (Date.now() < unlockMs) {
            if (existingClaimId === safeClaimId) {
              return res.json({
                transfer: rowToAdminTransfer(existingTransfer)
              });
            }
            const unlockLabel = formatDateLabel(new Date(unlockMs).toISOString());
            return res.status(409).json({
              error: `Active passcode is locked until ${unlockLabel}. Use Regenerate in the Passcodes tab to issue a new code.`
            });
          }
        }
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const expiresAtIso = new Date(Date.now() + CLAIM_EXPIRY_MS).toISOString();
      const oldClaimIdsToRevoke = Array.from(
        new Set(
          [previousClaimId.toLowerCase(), existingClaimId].filter(
            (id) => id && id !== safeClaimId && /^[a-f0-9]{64}$/.test(id)
          )
        )
      );
      for (const oldId of oldClaimIdsToRevoke) {
        await supabase.from("store_claims").update({ status: "revoked", updated_at: nowIso }).eq("claim_id", oldId).eq("status", "pending");
      }
      await supabase.from("vendors").update({ whatsapp_number: cleanPhone, claim_status: "pending", updated_at: nowIso }).eq("id", safeVendorId);
      const slug = sanitizeSlug2(vendorSlug || vendorName);
      const name = clampStr2(vendorName, 2, 100, "Storefront");
      const phoneLast4 = cleanPhone.slice(-4).padStart(4, "0");
      const { error: cErr } = await supabase.from("store_claims").upsert(
        {
          claim_id: safeClaimId,
          vendor_id: safeVendorId,
          vendor_slug: slug,
          vendor_name: name,
          phone_last4: phoneLast4,
          status: "pending",
          created_by: user.uid,
          created_at: nowIso,
          updated_at: nowIso,
          expires_at: expiresAtIso
        },
        { onConflict: "claim_id" }
      );
      if (cErr) throw new Error(cErr.message);
      const { data: savedTransfer, error: tErr } = await supabase.from("admin_transfers").upsert(
        {
          vendor_id: safeVendorId,
          vendor_name: name,
          vendor_slug: slug,
          target_phone: cleanPhone,
          passcode: cleanPasscode,
          claim_id: safeClaimId,
          status: "pending",
          created_by: user.uid,
          updated_at: nowIso
        },
        { onConflict: "vendor_id" }
      ).select("*").single();
      if (tErr) throw new Error(tErr.message);
      await recordAdminAuditLog(supabase, user, {
        action: forceRegenerate ? "passcode_regenerated" : "passcode_issued",
        targetType: "transfer",
        targetId: safeVendorId,
        targetLabel: name,
        details: `phoneLast4=${phoneLast4} \xB7 expiresAt=${expiresAtIso}`
      });
      res.json({
        transfer: rowToAdminTransfer(savedTransfer, {
          expires_at: expiresAtIso
        })
      });
    } catch (err) {
      handleApiError(res, err, "Failed to issue transfer.");
    }
  });
  router.post("/concierge/revoke", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const revokeRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("concierge-revoke", user.uid),
        60 * 60,
        40
      );
      if (!revokeRl.allowed) {
        res.setHeader?.("Retry-After", String(revokeRl.retryAfterSeconds));
        return res.status(429).json({ error: "Too many revoke requests in the last hour." });
      }
      const safeVendorId = sanitizeId3(req.body?.vendorId);
      const claimId = String(req.body?.claimId || "").toLowerCase();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (/^[a-f0-9]{64}$/.test(claimId)) {
        await supabase.from("store_claims").update({ status: "revoked", updated_at: nowIso }).eq("claim_id", claimId).eq("status", "pending");
      }
      await supabase.from("vendors").update({ claim_status: "none", updated_at: nowIso }).eq("id", safeVendorId);
      await supabase.from("admin_transfers").update({ status: "revoked", updated_at: nowIso }).eq("vendor_id", safeVendorId);
      await recordAdminAuditLog(supabase, req.user, {
        action: "passcode_revoked",
        targetType: "transfer",
        targetId: safeVendorId,
        details: "Transfer passcode revoked"
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to revoke transfer.");
    }
  });
  router.post("/concierge/log-send", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const rl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("concierge-send-log", user.uid),
        15 * 60,
        60
      );
      if (!rl.allowed) {
        return res.status(429).json({ error: "Rate limit reached." });
      }
      const safeVendorId = sanitizeId3(req.body?.vendorId);
      const vendorName = clampStr2(req.body?.vendorName, 1, 100, "Storefront");
      const channel = req.body?.channel === "copy" ? "copy" : "whatsapp";
      await recordAdminAuditLog(supabase, user, {
        action: "handover_sent",
        targetType: "transfer",
        targetId: safeVendorId,
        targetLabel: vendorName,
        details: `Handover message ${channel === "copy" ? "copied" : "opened in WhatsApp"}`
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to log handover send.");
    }
  });
  router.post("/concierge/claim-lookup", async (req, res) => {
    try {
      const supabase = getSupabase();
      const clientIp = extractClientIp(req.headers, req.ip);
      const ipRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("claim-lookup", clientIp),
        15 * 60,
        15
      );
      if (!ipRl.allowed) {
        res.setHeader?.("Retry-After", String(ipRl.retryAfterSeconds));
        return res.status(429).json({
          error: "Too many passcode attempts. Please wait 15 minutes or ask FindMyBites on WhatsApp for help."
        });
      }
      const rawClaimIds = Array.isArray(req.body?.claimIds) ? req.body.claimIds.map((c) => String(c || "").trim().toLowerCase()) : [String(req.body?.claimId || "").trim().toLowerCase()];
      const validClaimIds = Array.from(
        new Set(rawClaimIds.filter((c) => /^[a-f0-9]{64}$/.test(c)))
      ).sort().slice(0, 6);
      const normalizedLookupScope = validClaimIds.length > 0 ? crypto6.createHash("sha256").update(validClaimIds.join("|")).digest("hex").slice(0, 24) : clientIp;
      const storeRl = await checkServerlessRateLimit(
        supabase,
        hashRateLimitKey("claim-store-lock", normalizedLookupScope),
        15 * 60,
        5
      );
      if (!storeRl.allowed) {
        if (storeRl.currentCount === 6) {
          await recordAdminAuditLog(supabase, void 0, {
            action: "claim_lockout",
            targetType: "transfer",
            targetId: normalizedLookupScope,
            details: `Store claim lookup locked for 15 minutes after 5 failed attempts`
          });
        }
        res.setHeader?.("Retry-After", String(storeRl.retryAfterSeconds));
        return res.status(429).json({
          error: "Too many wrong passcode attempts for this store. Locked for 15 minutes \u2014 reply to FindMyBites on WhatsApp if you need a fresh code."
        });
      }
      if (validClaimIds.length === 0) {
        return res.json({ claim: null });
      }
      const { data: rows } = await supabase.from("store_claims").select("*").in("claim_id", validClaimIds);
      const list = rows || [];
      const data = list.find((r) => r.status === "pending") || list.find((r) => r.status === "claimed") || list[0];
      if (!data) {
        return res.json({ claim: null });
      }
      if (data.status === "pending" && isClaimExpired(data)) {
        return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
      }
      if (data.status === "revoked") {
        return res.json({ claim: null });
      }
      if (data.status === "claimed") {
        return res.status(409).json({
          error: 'This store has already been claimed. Switch to the "Sign In" tab to open your Vendor Portal.'
        });
      }
      res.json({
        claim: rowToStoreClaim(data),
        claimId: String(data.claim_id || "")
      });
    } catch (err) {
      handleApiError(res, err, "Failed to look up store claim.");
    }
  });
  router.post("/concierge/redeem", requireAuth, async (req, res) => {
    try {
      const supabase = getSupabase();
      const user = req.user;
      const clientIp = extractClientIp(req.headers, req.ip);
      const claimId = String(req.body?.claimId || "").toLowerCase();
      const vendorId = sanitizeId3(req.body?.vendorId);
      if (!/^[a-f0-9]{64}$/.test(claimId)) {
        return res.status(400).json({ error: "Invalid claim token." });
      }
      const [userRl, storeRl, ipRl] = await Promise.all([
        checkServerlessRateLimit(supabase, hashRateLimitKey("claim-redeem-user", user.uid), 15 * 60, 5),
        checkServerlessRateLimit(supabase, hashRateLimitKey("claim-redeem-store", vendorId), 15 * 60, 5),
        checkServerlessRateLimit(supabase, hashRateLimitKey("claim-redeem-ip", clientIp), 15 * 60, 10)
      ]);
      if (!userRl.allowed || !storeRl.allowed || !ipRl.allowed) {
        if (storeRl.currentCount === 6 || userRl.currentCount === 6) {
          await recordAdminAuditLog(supabase, user, {
            action: "claim_lockout",
            targetType: "transfer",
            targetId: vendorId,
            details: "Redeem rate limit triggered after repeated attempts"
          });
        }
        const retryAfter = Math.max(userRl.retryAfterSeconds, storeRl.retryAfterSeconds, ipRl.retryAfterSeconds);
        res.setHeader?.("Retry-After", String(retryAfter));
        return res.status(429).json({
          error: "Too many claim attempts. Please wait 15 minutes and try again."
        });
      }
      const { data: claim } = await supabase.from("store_claims").select("*").eq("claim_id", claimId).maybeSingle();
      if (!claim || claim.vendor_id !== vendorId) {
        return res.status(400).json({
          error: "Could not verify this store claim. Please double-check your phone number and secret code."
        });
      }
      if (claim.status === "claimed") {
        return res.status(409).json({
          error: 'This store has already been claimed. Switch to "Sign In" to access your Vendor Portal.'
        });
      }
      if (claim.status !== "pending") {
        return res.status(400).json({
          error: "This claim link is no longer active. Ask FindMyBites on WhatsApp for a fresh code."
        });
      }
      if (isClaimExpired(claim)) {
        return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
      }
      if (typeof claim.created_by === "string" && claim.created_by === user.uid) {
        return res.status(400).json({
          error: "You are signed into the FindMyBites admin account that created this store. Sign out or switch to the baker\u2019s Google/phone account to claim it."
        });
      }
      const legalConsentAccepted = req.body?.legalConsentAccepted === true;
      if (!legalConsentAccepted) {
        return res.status(400).json({
          error: "Please tick the box to accept the Terms & Conditions (including lead terms) and Privacy Policy before claiming your storefront."
        });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const { data: claimedRow, error: cErr } = await supabase.from("store_claims").update({ status: "claimed", claimed_by: user.uid, updated_at: nowIso }).eq("claim_id", claimId).eq("status", "pending").or(`expires_at.is.null,expires_at.gt.${nowIso}`).select("claim_id").maybeSingle();
      if (cErr) throw new Error(cErr.message);
      if (!claimedRow) {
        const { data: latestClaim } = await supabase.from("store_claims").select("status, expires_at").eq("claim_id", claimId).maybeSingle();
        if (latestClaim && latestClaim.status === "pending" && isClaimExpired(latestClaim)) {
          return res.status(410).json({ error: EXPIRED_CLAIM_ERROR });
        }
        return res.status(409).json({
          error: 'This store has already been claimed. Switch to "Sign In" to access your Vendor Portal.'
        });
      }
      const { data: existingVendorRow } = await supabase.from("vendors").select("category, plan_tier, custom_links").eq("id", vendorId).maybeSingle();
      const nextConsent = {
        acceptedAt: nowIso,
        acceptedByUid: user.uid,
        termsVersion: LEGAL_CONSENT_VERSION,
        privacyVersion: LEGAL_CONSENT_VERSION,
        leadTermsAcceptedAt: nowIso,
        leadTermsVersion: LEGAL_CONSENT_VERSION
      };
      const primaryCategory = typeof existingVendorRow?.category === "string" ? existingVendorRow.category : "Bakers & Cakes";
      const isPaid = existingVendorRow?.plan_tier === "business" || existingVendorRow?.plan_tier === "pro";
      const nextCustomLinks = buildStoredCustomLinks(
        existingVendorRow?.custom_links,
        void 0,
        void 0,
        void 0,
        void 0,
        void 0,
        primaryCategory,
        true,
        isPaid,
        nextConsent
      );
      const { data: updatedVendor, error: vErr } = await supabase.from("vendors").update({
        owner_id: user.uid,
        claim_status: "claimed",
        claimed_by_token: claimId,
        custom_links: nextCustomLinks,
        updated_at: nowIso
      }).eq("id", vendorId).select("*").maybeSingle();
      if (vErr) throw new Error(vErr.message);
      await supabase.from("admin_transfers").update({ status: "claimed", updated_at: nowIso }).eq("vendor_id", vendorId);
      await recordAdminAuditLog(supabase, user, {
        action: "store_claimed",
        targetType: "vendor",
        targetId: vendorId,
        targetLabel: String(claim.vendor_name || updatedVendor?.name || "Storefront"),
        details: `Claimed by user ${user.uid.slice(0, 12)}\u2026 (accepted Terms, Privacy & Lead Terms v${LEGAL_CONSENT_VERSION})`
      });
      res.json({
        ok: true,
        vendor: updatedVendor ? rowToVendor(updatedVendor, { includeLegalConsent: true }) : void 0
      });
    } catch (err) {
      handleApiError(res, err, "Failed to claim storefront.");
    }
  });
  const BOXBITE_CATALOG_OBJECT2 = "box-and-bite/catalog.json";
  const BOXBITE_FALLBACK_IMAGE = "/src/assets/images/boxbite_hero_editorial_1795424832776.webp";
  async function readBoxBiteCatalog(supabase) {
    try {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(BOXBITE_CATALOG_OBJECT2);
      if (error || !data) {
        return { products: [], builderItems: [] };
      }
      const text = await data.text();
      if (!text.trim()) {
        return { products: [], builderItems: [] };
      }
      const parsed = JSON.parse(text);
      return {
        products: Array.isArray(parsed.products) ? parsed.products : [],
        builderItems: Array.isArray(parsed.builderItems) ? parsed.builderItems : [],
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : void 0
      };
    } catch {
      return { products: [], builderItems: [] };
    }
  }
  async function writeBoxBiteCatalog(supabase, catalog) {
    const payload = {
      products: catalog.products,
      builderItems: catalog.builderItems,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const buffer = Buffer.from(JSON.stringify(payload), "utf8");
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(BOXBITE_CATALOG_OBJECT2, buffer, {
      contentType: "application/json",
      cacheControl: "0",
      upsert: true
    });
    if (error) {
      throw new Error(error.message);
    }
  }
  router.get("/box-bite-catalog", async (_req, res) => {
    try {
      const supabase = getSupabase();
      const catalog = await readBoxBiteCatalog(supabase);
      res.json({
        products: catalog.products,
        builderItems: catalog.builderItems
      });
    } catch (err) {
      handleApiError(res, err, "Failed to load BOX & BITE catalog.");
    }
  });
  router.put("/box-bite-products/:productId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const productId = sanitizeId3(req.params.productId, "bb-prod");
      const p = req.body || {};
      const validCategoryIds = /* @__PURE__ */ new Set([
        "welcome-onboarding",
        "employee-appreciation",
        "executive-client",
        "conference-townhall",
        "boardroom-meals",
        "festive-hampers",
        "bulk-chocolates-cookies"
      ]);
      const categoryId = typeof p.categoryId === "string" && validCategoryIds.has(p.categoryId) ? p.categoryId : "welcome-onboarding";
      const dietary = p.dietary === "non-veg" || p.dietary === "mixed" ? p.dietary : "veg";
      const samplePriceInr = Math.max(
        50,
        Math.min(25e4, Math.round(Number(p.samplePriceInr) || 990))
      );
      const bulkStartingPriceInr = Math.max(
        50,
        Math.min(25e4, Math.round(Number(p.bulkStartingPriceInr) || samplePriceInr))
      );
      const moqBulk = Math.max(2, Math.min(5e3, Math.round(Number(p.moqBulk) || 10)));
      const mainImage = p.image ? await uploadDataUrlIfNeeded(supabase, p.image, `box-and-bite/products/${productId}`) : BOXBITE_FALLBACK_IMAGE;
      const rawGallery = Array.isArray(p.gallery) ? p.gallery.slice(0, 4) : [];
      const resolvedGallery = [];
      for (let i = 0; i < rawGallery.length; i++) {
        const g = rawGallery[i];
        if (typeof g !== "string" || !g.trim()) continue;
        const uploaded = await uploadDataUrlIfNeeded(
          supabase,
          g,
          `box-and-bite/products/${productId}-g${i + 1}`
        );
        if (uploaded) resolvedGallery.push(uploaded);
      }
      const finalImage = mainImage || resolvedGallery[0] || BOXBITE_FALLBACK_IMAGE;
      const gallery = resolvedGallery.length > 0 ? resolvedGallery : [finalImage];
      const contents = Array.isArray(p.contents) ? p.contents.map((c) => typeof c === "string" ? c.trim().slice(0, 180) : "").filter(Boolean).slice(0, 15) : [];
      const rawTiers = Array.isArray(p.tiers) ? p.tiers.slice(0, 5) : [];
      const tiers = rawTiers.map((t, idx) => {
        const obj = t || {};
        const minQty = Math.max(1, Math.min(5e3, Math.round(Number(obj.minQty) || 1)));
        const unitPriceInr = Math.max(
          50,
          Math.min(25e4, Math.round(Number(obj.unitPriceInr) || samplePriceInr))
        );
        const maxQtyRaw = Number(obj.maxQty);
        return {
          id: sanitizeId3(obj.id || `tier-${idx + 1}`, "tier"),
          label: clampStr2(obj.label, 2, 80, `Tier ${idx + 1}`),
          minQty,
          ...Number.isFinite(maxQtyRaw) && maxQtyRaw >= minQty ? { maxQty: Math.round(maxQtyRaw) } : {},
          unitPriceInr,
          note: clampStr2(obj.note, 0, 120, "")
        };
      }).filter((t) => Boolean(t.label));
      const rawVariants = Array.isArray(p.variants) ? p.variants.slice(0, 6) : [];
      const variants = rawVariants.map((v, idx) => {
        const obj = v || {};
        return {
          id: sanitizeId3(obj.id || `var-${idx + 1}`, "var"),
          label: clampStr2(obj.label, 2, 100, `Variant ${idx + 1}`),
          dietary: obj.dietary === "non-veg" ? "non-veg" : "veg",
          priceDeltaInr: Math.max(-5e3, Math.min(5e4, Math.round(Number(obj.priceDeltaInr) || 0))),
          contentsNote: clampStr2(obj.contentsNote, 0, 200, "")
        };
      });
      const cust = p.customisationSupported || {};
      const disc = p.disclosures || {};
      const name = clampStr2(p.name, 2, 120, "BOX & BITE Corporate Box");
      const sanitizedProduct = {
        id: productId,
        slug: sanitizeSlug2(p.slug || name),
        sku: clampStr2(p.sku, 2, 32, "BB-CUS-01").toUpperCase(),
        name,
        categoryId,
        categoryName: clampStr2(p.categoryName, 2, 90, "Employee Welcome / Onboarding Boxes"),
        subtitle: clampStr2(p.subtitle, 2, 220, "Curated corporate gifting box"),
        description: clampStr2(p.description, 2, 1e3, "Custom curated Indian corporate gift box."),
        dietary,
        dietaryBadgeText: clampStr2(
          p.dietaryBadgeText,
          2,
          50,
          dietary === "veg" ? "100% Vegetarian" : dietary === "non-veg" ? "Non-Vegetarian" : "Veg & Non-Veg Options"
        ),
        servingsInfo: clampStr2(p.servingsInfo, 2, 100, "Curated for 1 recipient"),
        netWeightOrCount: clampStr2(p.netWeightOrCount, 2, 100, "400g net"),
        moqSingleSample: p.moqSingleSample !== false,
        moqBulk,
        samplePriceInr,
        bulkStartingPriceInr,
        isDemoPrice: Boolean(p.isDemoPrice),
        featured: Boolean(p.featured),
        image: finalImage,
        gallery,
        contents: contents.length > 0 ? contents : ["Assorted BOX & BITE artisanal assortment"],
        tiers: tiers.length > 0 ? tiers : [
          {
            id: "sample",
            label: "Single Sample Box",
            minQty: 1,
            maxQty: 1,
            unitPriceInr: samplePriceInr,
            note: "Sample dispatch rate"
          },
          {
            id: "bulk-moq",
            label: `Corporate Pack (${moqBulk}+ boxes)`,
            minQty: moqBulk,
            unitPriceInr: bulkStartingPriceInr,
            note: "Includes custom logo sleeve option"
          }
        ],
        variants: variants.length > 0 ? variants : [
          {
            id: "standard-veg",
            label: dietary === "non-veg" ? "Non-Vegetarian Standard Edition" : "100% Vegetarian Standard Edition",
            dietary: dietary === "non-veg" ? "non-veg" : "veg",
            priceDeltaInr: 0,
            contentsNote: "Prepared fresh in BOX & BITE partner kitchen."
          }
        ],
        customisationSupported: {
          logoBellySleeve: cust.logoBellySleeve !== false,
          ribbonChoice: cust.ribbonChoice !== false,
          printedWelcomeCard: cust.printedWelcomeCard !== false,
          foilStampingMinQty: Math.max(
            10,
            Math.min(1e3, Math.round(Number(cust.foilStampingMinQty) || 25))
          )
        },
        disclosures: {
          ingredientsPlaceholder: clampStr2(
            disc.ingredientsPlaceholder,
            2,
            600,
            "Placeholder ingredient list \u2014 final kitchen ingredient sheet provided with confirmed corporate batch."
          ),
          allergensPlaceholder: clampStr2(
            disc.allergensPlaceholder,
            2,
            600,
            "Prepared in a kitchen handling dairy, wheat/gluten, soy, peanuts, and tree nuts. Request batch-specific allergen sheet before dispatch."
          ),
          shelfLifeAndStorage: clampStr2(
            disc.shelfLifeAndStorage,
            2,
            300,
            "Store in a cool, dry place below 24\xB0C away from direct sunlight."
          ),
          deliveryTimeline: clampStr2(
            disc.deliveryTimeline,
            2,
            300,
            "Samples dispatch in 2\u20134 business days; bulk branded batches ship in 5\u20138 business days."
          )
        },
        active: p.active !== false,
        isCloudSaved: true,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedBy: req.user.uid
      };
      const catalog = await readBoxBiteCatalog(supabase);
      const nextProducts = catalog.products.filter((item) => item.id !== productId);
      nextProducts.unshift(sanitizedProduct);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        products: nextProducts
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: "box_bite_product_saved",
        targetType: "box_bite_product",
        targetId: productId,
        targetLabel: name,
        details: `sample=\u20B9${samplePriceInr} \xB7 active=${sanitizedProduct.active}`
      });
      res.json({ product: sanitizedProduct });
    } catch (err) {
      handleApiError(res, err, "Failed to save BOX & BITE product.");
    }
  });
  router.delete("/box-bite-products/:productId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const productId = sanitizeId3(req.params.productId);
      const catalog = await readBoxBiteCatalog(supabase);
      const nextProducts = catalog.products.filter((item) => item.id !== productId);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        products: nextProducts
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: "box_bite_product_deleted",
        targetType: "box_bite_product",
        targetId: productId
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete BOX & BITE product.");
    }
  });
  router.put("/box-bite-builder-items/:itemId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const itemId = sanitizeId3(req.params.itemId, "bb-item");
      const b = req.body || {};
      const validGroups = /* @__PURE__ */ new Set([
        "Snacks & Savouries",
        "Roasted Nuts",
        "Artisanal Chocolates",
        "Cookies & Brownies",
        "Beverages"
      ]);
      const group = typeof b.group === "string" && validGroups.has(b.group) ? b.group : "Snacks & Savouries";
      const sanitizedItem = {
        id: itemId,
        name: clampStr2(b.name, 2, 110, "Custom Builder Item"),
        group,
        portion: clampStr2(b.portion, 1, 60, "80g pack"),
        dietary: b.dietary === "non-veg" ? "non-veg" : "veg",
        priceInr: Math.max(20, Math.min(25e3, Math.round(Number(b.priceInr) || 150))),
        available: b.available !== false,
        ...typeof b.unavailableReason === "string" && b.unavailableReason.trim() ? { unavailableReason: b.unavailableReason.trim().slice(0, 80) } : {},
        note: clampStr2(b.note, 0, 160, ""),
        active: b.active !== false,
        isCloudSaved: true,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedBy: req.user.uid
      };
      const catalog = await readBoxBiteCatalog(supabase);
      const nextItems = catalog.builderItems.filter((i) => i.id !== itemId);
      nextItems.unshift(sanitizedItem);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        builderItems: nextItems
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: "box_bite_item_saved",
        targetType: "box_bite_item",
        targetId: itemId,
        targetLabel: String(sanitizedItem.name || itemId),
        details: `available=${String(sanitizedItem.available)}`
      });
      res.json({ item: sanitizedItem });
    } catch (err) {
      handleApiError(res, err, "Failed to save builder item.");
    }
  });
  router.delete("/box-bite-builder-items/:itemId", requireAdmin, async (req, res) => {
    try {
      const supabase = getSupabase();
      const itemId = sanitizeId3(req.params.itemId);
      const catalog = await readBoxBiteCatalog(supabase);
      const nextItems = catalog.builderItems.filter((i) => i.id !== itemId);
      await writeBoxBiteCatalog(supabase, {
        ...catalog,
        builderItems: nextItems
      });
      await recordAdminAuditLog(supabase, req.user, {
        action: "box_bite_item_deleted",
        targetType: "box_bite_item",
        targetId: itemId
      });
      res.json({ ok: true });
    } catch (err) {
      handleApiError(res, err, "Failed to delete builder item.");
    }
  });
  registerMysteryBoxRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    mediaBucket: MEDIA_BUCKET,
    uploadDataUrlIfNeeded,
    handleApiError,
    recordAdminAuditLog
  });
  registerRazorpayRoutes(router, {
    getSupabase,
    requireAuth,
    isRootAdmin,
    verifyFirebaseIdToken,
    mediaBucket: MEDIA_BUCKET,
    adminEmail: getPrimaryAdminEmail(),
    handleApiError
  });
  registerLeadsRoutes(router, {
    getSupabase,
    requireAuth,
    requireAdmin,
    isRootAdmin,
    handleApiError,
    recordAdminAuditLog,
    verifyFirebaseIdToken
  });
  return router;
}

// api/_lib/joshPlanner.ts
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var DEFAULT_COMMISSION_POLICY_TEXT = "No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.";
var KNOWN_COUNTRIES = [
  "India",
  "Dubai / UAE",
  "Sri Lanka",
  "Pakistan",
  "Bangladesh",
  "Nepal"
];
function detectMentionedCountry(text) {
  const lower = text.toLowerCase();
  if (/\b(pakistan|lahore|karachi|islamabad|rawalpindi|faisalabad|multan|peshawar)\b/.test(lower)) {
    return "Pakistan";
  }
  if (/\b(nepal|kathmandu|pokhara|lalitpur|patan|bhaktapur|biratnagar)\b/.test(lower)) {
    return "Nepal";
  }
  if (/\b(dubai|uae|abu dhabi|sharjah|ajman|al ain|ras al khaimah)\b/.test(lower)) {
    return "Dubai / UAE";
  }
  if (/\b(sri lanka|colombo|kandy|galle|negombo|jaffna)\b/.test(lower)) {
    return "Sri Lanka";
  }
  if (/\b(bangladesh|dhaka|chittagong|chattogram|sylhet|khulna|rajshahi)\b/.test(lower)) {
    return "Bangladesh";
  }
  if (/\b(india|mumbai|delhi|bengaluru|bangalore|hyderabad|chennai|kolkata|pune|kochi|jaipur|ahmedabad|goa|chandigarh|lucknow|indore|surat|coimbatore|vizag|visakhapatnam|secunderabad|telangana|kerala|maharashtra|karnataka|tamil nadu)\b/.test(
    lower
  )) {
    return "India";
  }
  return null;
}
function rankAndTrimVendors(vendors, targetCountry, queryText) {
  const qLower = queryText.toLowerCase();
  const tokens = qLower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3);
  const scored = vendors.map((v) => {
    let score = 0;
    if (targetCountry && targetCountry !== "All") {
      if (v.country.toLowerCase() === targetCountry.toLowerCase()) {
        score += 120;
      } else {
        score -= 80;
      }
    }
    if (v.planTier === "business" || v.planTier === "pro") score += 20;
    const hay = [
      v.name,
      v.category,
      v.city,
      v.area ?? "",
      v.state ?? "",
      v.country,
      v.tagline ?? "",
      ...v.specialties ?? [],
      ...v.serviceAreas ?? [],
      ...v.serviceStates ?? [],
      ...(v.products ?? []).flatMap((p) => [
        p.name,
        p.foodType ?? "",
        ...p.dietaryTags ?? []
      ])
    ].join(" ").toLowerCase();
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 18;
    }
    if (v.city && qLower.includes(v.city.toLowerCase())) score += 45;
    if (v.area && qLower.includes(v.area.toLowerCase())) score += 40;
    if (v.christmasSpecial && /christmas|xmas|plum|yule|nye|new year|festive/.test(qLower)) {
      score += 35;
    }
    return { v, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const sameCountry = targetCountry && targetCountry !== "All" ? scored.filter((item) => item.v.country.toLowerCase() === targetCountry.toLowerCase()) : scored;
  if (sameCountry.length >= 6) {
    return sameCountry.slice(0, 80).map((s) => s.v);
  }
  return scored.slice(0, 80).map((s) => s.v);
}
function buildCompactVendorDirectory(vendors) {
  return vendors.map((v) => {
    const coverage = v.allStatesCoverage ? `All ${v.country}` : v.serviceStates && v.serviceStates.length > 0 ? v.serviceStates.slice(0, 4).join("/") : "";
    const loc = [v.area, v.city, v.state, v.country].filter(Boolean).join(", ");
    const prodList = (v.products ?? []).slice(0, 8).map((p) => {
      const tags = [
        p.foodType === "veg" ? "Veg" : p.foodType === "non-veg" ? "Non-Veg" : "",
        ...(p.dietaryTags ?? []).slice(0, 3)
      ].filter(Boolean).join("/");
      const pricePart = p.priceUsd ? `~$${p.priceUsd}` : "";
      const unitPart = p.unit ? ` (${p.unit})` : "";
      const varPart = p.variants && p.variants.length > 0 ? ` [${p.variants.slice(0, 3).join(", ")}]` : "";
      return `${p.name}${pricePart ? ` ${pricePart}` : ""}${unitPart}${tags ? ` {${tags}}` : ""}${varPart}`;
    }).join(" ; ");
    return [
      `ID:${v.id}`,
      `Name:${v.name}`,
      `URL:/v/${v.slug || v.id}`,
      `Market:${v.marketplace === "food" ? "FindMyBites" : "PimpMyParty"}`,
      `Cat:${v.category}`,
      `Loc:${loc}`,
      coverage ? `Covers:${coverage}` : "",
      v.planTier ? `Plan:${v.planTier === "pro" ? "business" : v.planTier}` : "",
      v.startingPriceUsd ? `From:$${v.startingPriceUsd}` : "",
      (v.reviewCount ?? 0) > 0 && (v.rating ?? 0) > 0 ? `Rating:${v.rating} (${v.reviewCount} reviews)` : "Rating:New",
      v.specialties?.length ? `Specialties:${v.specialties.slice(0, 5).join(", ")}` : "",
      v.christmasSpecial ? `ChristmasOffer:${v.christmasOffer || "Taking Christmas & NYE Pre-Orders"}` : "",
      prodList ? `Menu:[${prodList}]` : ""
    ].filter(Boolean).join(" | ");
  }).join("\n");
}
function stripJsonFences(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  return trimmed;
}
function buildSmartLocalFallback(message, rankedVendors, targetCountry, currency, commissionPolicy = DEFAULT_COMMISSION_POLICY_TEXT) {
  const lower = message.toLowerCase();
  const isCorporate = /corporate|office|bulk|hamper|box\s*&?\s*bite|client gift|diwali|employee/.test(lower);
  const isListBusiness = /list my|sell cake|join findmybites|baker plan|pricing plan|subscription|how to list/.test(lower);
  const isChristmas = /christmas|xmas|plum cake|yule log|feast|turkey|roast|nye|new year/.test(lower);
  const localMatches = rankedVendors.filter((v) => !targetCountry || targetCountry === "All" || v.country === targetCountry).slice(0, 4);
  const recommendedIds = localMatches.map((v) => v.id);
  const countryLabel = targetCountry && targetCountry !== "All" ? targetCountry : "your area";
  if (isCorporate) {
    return {
      reply: `For corporate gifting & bulk branded food hampers, check out **BOX & BITE by FindMyBites** \u2014 customizable dessert & snack boxes with your company logo sleeves, GST invoicing, and dispatch across India (MOQ starting from 15\u201325 boxes). I've also pulled our top local hamper & bake studios in ${countryLabel} below so you can browse menus and enquire easily!`,
      recommendedVendorIds: recommendedIds,
      estimatedBudget: `Varies by box count (custom bulk quotes in ${currency})`,
      checklist: [
        "Confirm total box quantity & delivery pincode(s)",
        "Pick Veg / Eggless / Sugar-Free or Assorted selection",
        "Share company logo for custom sleeve branding",
        "Lock dispatch date at least 4\u20137 days in advance"
      ],
      suggestedAction: "box_and_bite",
      fallback: true
    };
  }
  if (isListBusiness) {
    return {
      reply: `You can list your bakery, kitchen, catering, or event brand on **FindMyBites \xD7 PimpMyParty** in under 2 minutes with a free storefront and free QR poster! ${commissionPolicy} Every store gets a shareable storefront link (\`findmybites.com/v/your-store\`), an Instagram Bio-Link (\`findmybites.com/fmb/your-handle\`), WhatsApp enquiry buttons, and access to our Baker Growth Hub & Cake Pricing Kit. Start on the Free Plan right away, or upgrade to the Business Plan for online ordering tools and top search ranking!`,
      recommendedVendorIds: [],
      estimatedBudget: `Free Plan to start \xB7 Business Plan available in ${currency}`,
      checklist: [
        'Click "List your business" and select your Country, State & Area',
        "Upload 3\u20136 crisp photos of your best cakes or packages with prices",
        "Add your WhatsApp number & Google Maps link for instant customer trust",
        "Share your new /fmb/ Bio-Link in your Instagram bio"
      ],
      suggestedAction: "list_business",
      fallback: true
    };
  }
  const vendorNames = localMatches.length > 0 ? localMatches.map((v) => `**${v.name}** (${v.city})`).join(", ") : "";
  return {
    reply: localMatches.length > 0 ? `I found ${localMatches.length} verified ${isChristmas ? "festive " : ""}vendors in **${countryLabel}** matching your request: ${vendorNames}. Tap any card below to view their full menu, eggless/dietary tags, and enquire or order on FindMyBites. Want me to narrow down by exact area, guest count, or budget?` : `I'm here to help plan your cakes, desserts, catering, or party in **${countryLabel}**! Tell me your **city/area, guest count, occasion, and budget** (plus any preferences like Eggless, Sugar-Free, or Veg), and I'll match you with the best local vendors and a step-by-step plan.`,
    recommendedVendorIds: recommendedIds,
    estimatedBudget: `Direct vendor menu prices in ${currency}`,
    checklist: [
      "Share your event date, city/neighbourhood, and guest count",
      "Confirm dietary preferences (Eggless, Pure Veg, Sugar-Free, Gluten-Free)",
      "Tap any recommended vendor to browse real menu prices & photos",
      "Confirm availability & delivery slot with your chosen vendor"
    ],
    suggestedAction: isChristmas ? "christmas_menu" : "none",
    fallback: true
  };
}
async function runJoshEventPlanner(body) {
  const {
    message = "",
    history = [],
    vendors = [],
    christmasDishes = [],
    boxBiteProducts = [],
    currency = "INR",
    userLocation = "",
    userCountry = "",
    userState = "",
    commissionPolicyText = ""
  } = body;
  const commissionPolicy = String(commissionPolicyText || "").trim() || DEFAULT_COMMISSION_POLICY_TEXT;
  const trimmedMessage = String(message).trim();
  if (!trimmedMessage) {
    throw new Error("Message is required");
  }
  const combinedUserText = [
    ...history.filter((h) => h.role === "user").slice(-3).map((h) => h.text),
    trimmedMessage
  ].join(" ");
  const mentionedCountry = detectMentionedCountry(combinedUserText);
  const effectiveCountry = mentionedCountry || (userCountry && userCountry !== "All" && KNOWN_COUNTRIES.includes(userCountry) ? userCountry : null);
  const rankedVendors = rankAndTrimVendors(vendors, effectiveCountry, combinedUserText);
  const validVendorIds = new Set(vendors.map((v) => v.id));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return buildSmartLocalFallback(
      trimmedMessage,
      rankedVendors,
      effectiveCountry,
      currency,
      commissionPolicy
    );
  }
  const vendorContext = buildCompactVendorDirectory(rankedVendors);
  const christmasContext = christmasDishes.length > 0 ? christmasDishes.slice(0, 35).map(
    (d) => `${d.name} (${d.category}, ${d.foodType || "mixed"}${d.priceInr ? `, \u20B9${d.priceInr}` : ""}${d.serves ? `, ${d.serves}` : ""})`
  ).join(" | ") : "Custom Hyderabad Christmas Dinner & Lunch Menu (Roast Chicken, Plum Cakes, Biryani, Appetizers, Desserts) + Pan-regional Christmas Plum Cake Bakers.";
  const boxBiteContext = boxBiteProducts.length > 0 ? boxBiteProducts.slice(0, 20).map(
    (b) => `${b.name}${b.category ? ` [${b.category}]` : ""}${b.priceInr ? ` \u20B9${b.priceInr}` : ""}${b.moq ? ` (MOQ ${b.moq})` : ""}${b.tagline ? ` - ${b.tagline}` : ""}`
  ).join(" | ") : "BOX & BITE Corporate Food Gifting: Custom branded dessert boxes, brownie hampers, healthy dry-fruit & artisan treat boxes with company logo sleeves, GST billing, pan-India dispatch.";
  const systemInstruction = `You are the super-helpful **Plan your Event** Concierge for **FindMyBites \xD7 PimpMyParty** (www.findmybites.com).

## PLATFORM KNOWLEDGE (YOU KNOW EVERYTHING ABOUT FINDMYBITES \xD7 PIMPMYPARTY):
1. **FindMyBites (Food Marketplace)**: Verified Home Bakers, Custom Birthday/Wedding Cakes, Eggless & Sugar-Free Cakes, Brownies, Cupcakes, Cheesecakes, Cloud Kitchens, Catering, Live Food Counters, Mocktail & Bartending Bars, Snack Boxes, Mithai & Gifting Hampers.
2. **PimpMyParty (Events Marketplace)**: Birthday & Wedding Decor, Balloon Stylists, Photography & Videography, DJs & Live Bands, Anchors/MCs, Magicians, Kids Entertainment, Return Gifts, Party Planners.
3. **Pricing & Commission Policy**: ${commissionPolicy} Never promise "0% commission" or "zero commission". Every vendor gets a free one-page storefront and a free printable QR menu poster.
4. **Service Area**: Launching in Hyderabad first, with more cities soon.
5. **BOX & BITE (Corporate Gifting Sub-Brand)**: Custom branded corporate food & dessert gift boxes with custom logo sleeves, Build-Your-Own-Box builder, GST invoicing, bulk employee & client gifting.
   Live BOX & BITE Catalog: ${boxBiteContext}
6. **Christmas & NYE 2026 Specials**: Plum cakes, Yule logs, festive gift hampers, NYE bars & decor \u2014 plus a dedicated **Hyderabad Christmas Dinner & Lunch Custom Menu Builder**.
   Live Christmas Menu Highlights: ${christmasContext}
7. **For Vendors / Bakers**: Anyone can list their store in 2 minutes (Free Plan to start; Business Plan for direct online ordering, top search ranking & promo banners). Every vendor gets a live storefront (/v/slug), an Instagram Bio-Link (/fmb/handle), Google Business Profile linking toolkit, Cake Pricing Kit calculator, and Growth Hub inside their Vendor Dashboard.

## CRITICAL GEOGRAPHY & ISOLATION RULES (NEVER VIOLATE):
- Customer's detected location: ${userLocation || "Not shared yet"}
- Customer's active country: ${effectiveCountry || "India"}
- Customer's active state: ${userState || "Not specified"}
- Customer's preferred currency: ${currency}
- **STRICT LOCATION RULE**: Never recommend a vendor from outside the customer's country or far outside their requested city/region.
- Always prioritize vendors matching the customer's requested city/area and country. If a vendor has "Covers:All <Country>" or covers the customer's state, you may recommend them for that country.
- If NO vendor in the catalog matches the customer's specific city/country yet, DO NOT invent fake vendors and DO NOT recommend vendors from another country \u2014 instead tell them honestly that we're onboarding more bakers/vendors in their city and offer to help them post an Event Request or check nearby cities in their SAME country.

## RESPONSE STYLE:
- Warm, practical, crisp, and tailored to what the user asked (birthday cakes, brownies, eggless cakes, weddings, house parties, corporate gifting, or listing a business).
- Reference REAL products, prices (converted roughly into ${currency} if helpful), dietary tags (Eggless, Pure Veg, Sugar-Free, Jaggery, etc.), and specific vendor names from the live catalog below.
- Only return vendor IDs in \`recommendedVendorIds\` that appear EXACTLY in the Live Catalog below and match the customer's country (max 4 IDs).
- Set \`suggestedAction\` to:
  - "box_and_bite" if the user asks about corporate gifting, bulk office boxes, employee hampers, or BOX & BITE.
  - "list_business" if the user asks how to join/list as a baker/vendor or asks about vendor plans.
  - "christmas_menu" if the user asks about Hyderabad Christmas dinner/lunch feast or Christmas plum cake specials.
  - "none" otherwise.

## LIVE VENDOR CATALOG (${rankedVendors.length} relevant verified stores):
${vendorContext || "No vendors loaded for this region yet."}`;
  const conversationLines = history.slice(-8).map((h) => `${h.role === "user" ? "Customer" : "Event Planner"}: ${h.text}`).join("\n");
  const userPrompt = `${conversationLines ? `Recent conversation:
${conversationLines}

` : ""}Customer's latest message: ${trimmedMessage}`;
  const modelId = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim() || "gemini-2.5-flash";
  const supportsThinkingLevel = /^gemini-(3|4)/i.test(modelId);
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    const response = await ai.models.generateContent({
      model: modelId,
      contents: userPrompt,
      config: {
        systemInstruction,
        ...supportsThinkingLevel ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {},
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: "Warm, detailed, actionable answer referencing real local vendors, specific products/dietary options, or platform features. Use concise formatting."
            },
            recommendedVendorIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Up to 4 exact vendor IDs from the live catalog matching the customer country & request."
            },
            estimatedBudget: {
              type: Type.STRING,
              description: 'Realistic estimated budget range in the user currency (or "Free to start" for vendor listing queries).'
            },
            checklist: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 to 5 crisp, actionable next steps."
            },
            suggestedAction: {
              type: Type.STRING,
              description: "One of: none, box_and_bite, list_business, christmas_menu"
            }
          },
          required: ["reply", "recommendedVendorIds", "estimatedBudget", "checklist"]
        }
      }
    });
    const rawText = stripJsonFences(response.text || "{}");
    const parsed = JSON.parse(rawText);
    const filteredIds = Array.isArray(parsed.recommendedVendorIds) ? parsed.recommendedVendorIds.filter((id) => typeof id === "string" && validVendorIds.has(id)).filter((id) => {
      if (!effectiveCountry || effectiveCountry === "All") return true;
      const found = vendors.find((v) => v.id === id);
      return !found || found.country.toLowerCase() === effectiveCountry.toLowerCase();
    }).slice(0, 4) : [];
    const validActions = /* @__PURE__ */ new Set(["none", "box_and_bite", "list_business", "christmas_menu"]);
    const suggestedAction = typeof parsed.suggestedAction === "string" && validActions.has(parsed.suggestedAction) ? parsed.suggestedAction : "none";
    return {
      reply: typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : buildSmartLocalFallback(
        trimmedMessage,
        rankedVendors,
        effectiveCountry,
        currency,
        commissionPolicy
      ).reply,
      recommendedVendorIds: filteredIds,
      estimatedBudget: typeof parsed.estimatedBudget === "string" && parsed.estimatedBudget.trim() ? parsed.estimatedBudget.trim() : `Custom quote in ${currency}`,
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist.filter((c) => typeof c === "string" && c.trim().length > 0).slice(0, 5) : [],
      suggestedAction,
      model: modelId
    };
  } catch (err) {
    const errObj = err;
    console.error("[Josh AI Event Planner] Gemini request failed, returning smart local fallback:", {
      model: modelId,
      status: errObj?.status,
      code: errObj?.code,
      message: errObj?.message || String(err)
    });
    return buildSmartLocalFallback(
      trimmedMessage,
      rankedVendors,
      effectiveCountry,
      currency,
      commissionPolicy
    );
  }
}

// api/_lib/productAiWriter.ts
import { GoogleGenAI as GoogleGenAI2, Type as Type2 } from "@google/genai";
var DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
var MAX_BASE64_LENGTH = 28e5;
async function generateProductCopy(input) {
  const productName = String(input.productName || "").trim().slice(0, 120);
  if (!productName) {
    throw new Error("Product name is required to write copy.");
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "AI Writer is not configured yet (missing GEMINI_API_KEY on the server)."
    );
  }
  const category = String(input.category || "Home Bakery & Catering").trim().slice(0, 80);
  const vendorName = String(input.vendorName || "").trim().slice(0, 100);
  const city = String(input.city || "Hyderabad").trim().slice(0, 60);
  const priceLabel = String(input.priceLabel || "").trim().slice(0, 40);
  const ai = new GoogleGenAI2({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const promptText = [
    `Write concise, authentic, appetizing sales copy for a local celebration food/event vendor on FindMyBites.`,
    `Product Name: ${productName}`,
    vendorName ? `Store Name: ${vendorName}` : "",
    `Category: ${category}`,
    `City: ${city}`,
    priceLabel ? `Price: ${priceLabel}` : "",
    ``,
    `Return JSON with exactly two fields:`,
    `1. "description": 1\u20132 short, mouth-watering sentences (max 200 characters) describing the taste, texture, or inclusions for a menu card. No hype spam or fake claims.`,
    `2. "instagramCaption": A warm, engaging Instagram caption (2\u20133 short lines + 5\u20137 relevant local hashtags including #${city.replace(/[^a-zA-Z0-9]/g, "") || "Hyderabad"}) inviting customers to order directly via link in bio or WhatsApp.`,
    input.imageDataUrl ? `Use the attached product photo to accurately describe visible details (frosting, toppings, colours, packaging, or presentation).` : ""
  ].filter(Boolean).join("\n");
  const parts = [{ text: promptText }];
  if (typeof input.imageDataUrl === "string" && input.imageDataUrl.trim()) {
    const trimmed = input.imageDataUrl.trim();
    const match = DATA_URL_REGEX.exec(trimmed);
    if (match && match[2].length <= MAX_BASE64_LENGTH) {
      const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
      parts.push({
        inlineData: {
          mimeType,
          data: match[2]
        }
      });
    }
  }
  const modelId = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim() || "gemini-2.5-flash";
  let response;
  try {
    response = await ai.models.generateContent({
      model: modelId,
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type2.OBJECT,
          properties: {
            description: {
              type: Type2.STRING,
              description: "Short 1-2 sentence storefront product description (max 220 chars)."
            },
            instagramCaption: {
              type: Type2.STRING,
              description: "Ready-to-post Instagram caption with local hashtags."
            }
          },
          required: ["description", "instagramCaption"]
        }
      }
    });
  } catch (err) {
    const errObj = err;
    console.error("[AI Product Copy] Gemini request failed:", {
      model: modelId,
      status: errObj?.status,
      code: errObj?.code,
      message: errObj?.message || String(err)
    });
    throw new Error(
      `AI Writer failed with model "${modelId}". Please verify GEMINI_API_KEY and GEMINI_MODEL on the server.`
    );
  }
  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("AI Writer returned an empty response. Please try again.");
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("AI Writer returned an unreadable response. Please try again.");
  }
  const description = String(parsed.description || "").trim().slice(0, 260);
  const instagramCaption = String(parsed.instagramCaption || "").trim().slice(0, 700);
  if (!description && !instagramCaption) {
    throw new Error("AI Writer did not generate copy. Please try again.");
  }
  return { description, instagramCaption };
}

// api/_lib/aiGuards.ts
var MAX_EVENT_PLANNER_BYTES = 262144;
var MAX_PRODUCT_COPY_BYTES = 36e5;
function estimateBodyBytes(body, contentLengthHeader) {
  const cl = Array.isArray(contentLengthHeader) ? contentLengthHeader[0] : contentLengthHeader;
  if (cl && /^\d+$/.test(cl.trim())) {
    return Number(cl.trim());
  }
  try {
    return Buffer.byteLength(JSON.stringify(body ?? {}), "utf8");
  } catch {
    return MAX_PRODUCT_COPY_BYTES + 1;
  }
}
async function guardEventPlannerRequest(headers, rawBody, fallbackIp) {
  const byteSize = estimateBodyBytes(rawBody, headers?.["content-length"]);
  if (byteSize > MAX_EVENT_PLANNER_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Request payload is too large for the Event Planner."
    };
  }
  const body = rawBody && typeof rawBody === "object" ? rawBody : {};
  const trimmedMessage = typeof body.message === "string" ? body.message.trim() : "";
  if (!trimmedMessage) {
    return { ok: false, status: 400, error: "Message is required." };
  }
  if (trimmedMessage.length > 1500) {
    return {
      ok: false,
      status: 400,
      error: "Message is too long (maximum 1,500 characters)."
    };
  }
  const ip = extractClientIp(headers, fallbackIp);
  const supabase = getSupabaseOrNull();
  const rl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey("ai-event-planner", ip),
    15 * 60,
    // 15-minute window
    20
    // max 20 planner messages per IP per 15 min
  );
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: `You have reached the Event Planner limit for now. Please try again in ${Math.ceil(rl.retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds: rl.retryAfterSeconds
    };
  }
  const sanitizedHistory = Array.isArray(body.history) ? body.history.slice(-12).filter(
    (h) => Boolean(h) && (h.role === "user" || h.role === "assistant") && typeof h.text === "string"
  ).map((h) => ({ role: h.role, text: h.text.slice(0, 1500) })) : [];
  return {
    ok: true,
    data: {
      ...body,
      message: trimmedMessage,
      history: sanitizedHistory,
      vendors: Array.isArray(body.vendors) ? body.vendors.slice(0, 120) : [],
      christmasDishes: Array.isArray(body.christmasDishes) ? body.christmasDishes.slice(0, 40) : [],
      boxBiteProducts: Array.isArray(body.boxBiteProducts) ? body.boxBiteProducts.slice(0, 25) : [],
      commissionPolicyText: typeof body.commissionPolicyText === "string" ? body.commissionPolicyText.trim().slice(0, 400) : void 0
    }
  };
}
async function guardProductCopyRequest(headers, rawBody) {
  const byteSize = estimateBodyBytes(rawBody, headers?.["content-length"]);
  if (byteSize > MAX_PRODUCT_COPY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Request payload is too large for the AI Writer."
    };
  }
  const rawAuth = headers?.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : String(rawAuth || "");
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Sign in required to use the AI Writer." };
  }
  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(authHeader.slice(7).trim());
  } catch {
    return { ok: false, status: 401, error: "Invalid or expired sign-in session." };
  }
  const admin = isRootAdmin(decoded);
  if (!admin) {
    const ownsBusiness = await userOwnsActiveBusinessVendor(decoded.uid);
    if (!ownsBusiness) {
      return {
        ok: false,
        status: 403,
        error: "The AI Product Copy & Instagram Writer is available on the Business Plan."
      };
    }
  }
  const supabase = getSupabaseOrNull();
  const dailyLimit = admin ? 200 : 30;
  const rl = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey("ai-product-copy-daily", decoded.uid),
    24 * 60 * 60,
    dailyLimit
  );
  if (!rl.allowed) {
    return {
      ok: false,
      status: 429,
      error: `Daily AI Writer quota (${dailyLimit}/day) reached. Your quota resets automatically in ${Math.ceil(rl.retryAfterSeconds / 3600)} hour(s).`,
      retryAfterSeconds: rl.retryAfterSeconds
    };
  }
  const body = rawBody && typeof rawBody === "object" ? rawBody : {};
  if (!body.productName || !String(body.productName).trim()) {
    return { ok: false, status: 400, error: "Product name is required." };
  }
  return { ok: true, data: body };
}

// api/sitemap.ts
var DEFAULT_SITE_ORIGIN = "https://www.findmybites.com";
var DEMO_VENDOR_SLUGS = /* @__PURE__ */ new Set([
  "saffron-crumb-mumbai",
  "saffron-crumb-atelier-mumbai",
  "saffron-crumb",
  "royal-chaat-live-delhi",
  "chaat-royal-live-delhi",
  "chaat-royal-live",
  "botanical-bar-dubai",
  "marigold-decor-dubai",
  "velvet-petal-decor-dubai",
  "velvet-petal-decor",
  "festive-hamper-bengaluru",
  "ceylon-feast-colombo",
  "cinnamon-coast-caterers-colombo",
  "cinnamon-coast-caterers",
  "lahore-shahi-caterers",
  "shahi-tandoor-lahore",
  "dhaka-velvet-bakes",
  "himalayan-bloom-kathmandu",
  "marigold-house-kathmandu",
  "pulse-nights-mumbai",
  "karachi-sweet-home-baker",
  "colombo-moments-photo",
  "pastel-pop-balloons-bengaluru",
  "pop-and-twirl-balloons-bengaluru",
  "pop-twirl-balloons",
  "qasr-dates-mithai-dubai",
  "oasis-mocktail-cart-dubai",
  "oasis-mocktail-cart",
  "chhatarpur-villa-lawns-delhi",
  "spin360-booths-mumbai"
]);
var STATE_NAME_SLUGS = /* @__PURE__ */ new Set([
  "telangana",
  "andhra-pradesh",
  "maharashtra",
  "karnataka",
  "tamil-nadu",
  "uttar-pradesh",
  "delhi-ncr",
  "kerala",
  "west-bengal",
  "gujarat",
  "rajasthan"
]);
var DUPLICATE_CATEGORY_SLUGS = /* @__PURE__ */ new Set([
  "birthday-cakes",
  "custom-birthday-cakes",
  "cakes-near-me",
  "christmas-plum-cakes",
  "plum-cakes",
  "brownies-near-me"
]);
function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function sanitizeSlugSegment(raw) {
  return raw.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96);
}
function extractExtraCategories(customLinks) {
  if (!Array.isArray(customLinks)) return [];
  for (const item of customLinks) {
    if (item && typeof item === "object" && item.id === "__fmb_extra_categories__" && Array.isArray(item.categories)) {
      return item.categories.map((c) => sanitizeSlugSegment(String(c || ""))).filter((s) => Boolean(s) && !DUPLICATE_CATEGORY_SLUGS.has(s));
    }
  }
  return [];
}
function extractExtraCategoryNames(customLinks) {
  if (!Array.isArray(customLinks)) return [];
  for (const item of customLinks) {
    if (item && typeof item === "object" && item.id === "__fmb_extra_categories__" && Array.isArray(item.categories)) {
      return item.categories.map((c) => String(c || "").trim()).filter(Boolean);
    }
  }
  return [];
}
function extractShopVisibility(customLinks) {
  if (!Array.isArray(customLinks)) return "selected_items";
  for (const item of customLinks) {
    if (item && typeof item === "object" && item.id === "__fmb_ordering_config__") {
      const cfg = item.config;
      if (cfg?.shopVisibility === "hide_all") return "hide_all";
    }
  }
  return "selected_items";
}
function hasCustomPhoto(image) {
  const img = String(image || "").trim();
  if (!img) return false;
  if (img.includes("cat-bakers.png")) return false;
  if (img.includes("images.unsplash.com/photo-1578985545062")) return false;
  return true;
}
async function fetchIndexableCloudVendors() {
  const supaUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supaUrl || !supaKey) return [];
  try {
    const rows = [];
    const pageSize = 200;
    for (let offset = 0; offset < 2e3; offset += pageSize) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5e3);
      const resp = await fetch(
        `${supaUrl}/rest/v1/vendors?select=slug,bio_handle,city,state,area,category,specialties,custom_links,service_areas,products,image,updated_at&status=eq.active&order=updated_at.desc&limit=${pageSize}&offset=${offset}`,
        {
          headers: {
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`
          },
          signal: controller.signal
        }
      );
      clearTimeout(timeout);
      if (!resp.ok) break;
      const batch = await resp.json();
      if (!Array.isArray(batch) || batch.length === 0) break;
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }
    const out = [];
    for (const row of rows) {
      const slug = sanitizeSlugSegment(row.slug || "");
      if (!slug || DEMO_VENDOR_SLUGS.has(slug)) continue;
      const bio = sanitizeSlugSegment(row.bio_handle || "");
      if (bio && DEMO_VENDOR_SLUGS.has(bio)) continue;
      const products = Array.isArray(row.products) ? row.products : [];
      if (products.length === 0) continue;
      const isStorefrontIndexable = hasCustomPhoto(row.image);
      const extraCategoryNames = extractExtraCategoryNames(row.custom_links);
      const shopVisibility = extractShopVisibility(row.custom_links);
      const vendorForShop = {
        slug,
        status: "active",
        isDemo: false,
        category: row.category || "",
        extraCategories: extraCategoryNames,
        shopVisibility
      };
      const shownShopProductSlugs = [];
      for (const rawProd of products) {
        if (!rawProd || typeof rawProd !== "object") continue;
        const p = rawProd;
        if (isProductShownInShop(vendorForShop, p)) {
          shownShopProductSlugs.push(buildShopProductSlug(p));
        }
      }
      if (!isStorefrontIndexable && shownShopProductSlugs.length === 0) continue;
      const citySlug = sanitizeSlugSegment(row.city || "");
      const stateSlug = sanitizeSlugSegment(row.state || "");
      const areaSlug = sanitizeSlugSegment(row.area || "");
      const categorySlug = sanitizeSlugSegment(row.category || "");
      const extraCategorySlugs = extractExtraCategories(row.custom_links);
      const allCatNames = [row.category || "", ...extraCategorySlugs].join(" ").toLowerCase();
      const isBaker = allCatNames.includes("baker") || allCatNames.includes("cake") || allCatNames.includes("dessert");
      const specialtiesText = Array.isArray(row.specialties) ? row.specialties.map((s) => String(s || "")).join(" ") : "";
      const productText = products.map((p) => `${String(p?.name || "")} ${String(p?.description || "")}`).join(" ");
      const catalogHaystack = `${specialtiesText} ${productText}`.toLowerCase();
      const serviceAreaSlugs = Array.isArray(row.service_areas) ? row.service_areas.map((s) => sanitizeSlugSegment(String(s || ""))).filter(
        (s) => Boolean(s) && s !== citySlug && s !== stateSlug && !STATE_NAME_SLUGS.has(s)
      ) : [];
      const shownShopCategorySlugs = [];
      if (shownShopProductSlugs.length > 0 && categorySlug) {
        shownShopCategorySlugs.push(categorySlug);
      }
      const lastmod = typeof row.updated_at === "string" ? row.updated_at.slice(0, 10) : void 0;
      out.push({
        slug,
        citySlug: citySlug || void 0,
        stateSlug: stateSlug || void 0,
        areaSlug: areaSlug && areaSlug !== citySlug && areaSlug !== stateSlug && !STATE_NAME_SLUGS.has(areaSlug) ? areaSlug : void 0,
        categorySlug: categorySlug && !DUPLICATE_CATEGORY_SLUGS.has(categorySlug) ? categorySlug : void 0,
        extraCategorySlugs,
        isBaker,
        isStorefrontIndexable,
        catalogHaystack,
        serviceAreaSlugs,
        shownShopProductSlugs,
        shownShopCategorySlugs,
        lastmod
      });
    }
    return out;
  } catch {
    return [];
  }
}
function getCanonicalCategorySlugsForVendor(v) {
  const slugs = /* @__PURE__ */ new Set();
  if (v.categorySlug) slugs.add(v.categorySlug);
  for (const extra of v.extraCategorySlugs) slugs.add(extra);
  if (v.isBaker) {
    slugs.add("home-bakers");
    slugs.add("custom-cakes");
    if (/\beggless\b|\begg-free\b|\begg\s+free\b/.test(v.catalogHaystack)) {
      slugs.add("eggless-cakes");
    }
    if (/\bbento\b/.test(v.catalogHaystack)) {
      slugs.add("bento-cakes");
    }
    if (/\bbrownie/.test(v.catalogHaystack)) {
      slugs.add("brownies");
    }
    if (/\bchristmas\b|\bplum\b/.test(v.catalogHaystack)) {
      slugs.add("christmas-cakes");
    }
  }
  return Array.from(slugs).filter((s) => !DUPLICATE_CATEGORY_SLUGS.has(s));
}
async function buildDynamicSitemapXml(origin = DEFAULT_SITE_ORIGIN) {
  const siteOrigin = origin.replace(/\/$/, "");
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const cloudVendors = await fetchIndexableCloudVendors();
  const seen = /* @__PURE__ */ new Set();
  const entries = [];
  const pushUrl = (loc, priority, changefreq, lastmod = today) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc, lastmod, changefreq, priority });
  };
  pushUrl(`${siteOrigin}/`, "1.0", "daily");
  pushUrl(`${siteOrigin}/mystery-boxes`, "0.9", "weekly");
  pushUrl(`${siteOrigin}/box-and-bite`, "0.9", "weekly");
  pushUrl(`${siteOrigin}/for-bakers`, "0.85", "weekly");
  pushUrl(`${siteOrigin}/contact`, "0.6", "monthly");
  const storefrontVendors = cloudVendors.filter((v) => v.isStorefrontIndexable);
  const activeCategories = /* @__PURE__ */ new Set();
  for (const v of storefrontVendors) {
    for (const catSlug of getCanonicalCategorySlugsForVendor(v)) {
      activeCategories.add(catSlug);
    }
  }
  for (const cat of activeCategories) {
    pushUrl(`${siteOrigin}/category/${encodeURIComponent(cat)}`, "0.82", "weekly");
  }
  const activeShopCategories = /* @__PURE__ */ new Set();
  let totalShownShopItems = 0;
  for (const v of cloudVendors) {
    totalShownShopItems += v.shownShopProductSlugs.length;
    for (const sc of v.shownShopCategorySlugs) activeShopCategories.add(sc);
  }
  if (totalShownShopItems > 0) {
    pushUrl(`${siteOrigin}/shop`, "0.92", "daily");
    for (const catSlug of activeShopCategories) {
      pushUrl(`${siteOrigin}/shop/category/${encodeURIComponent(catSlug)}`, "0.84", "daily");
    }
    for (const v of cloudVendors) {
      const lm = v.lastmod || today;
      for (const productSlug of v.shownShopProductSlugs) {
        pushUrl(
          `${siteOrigin}/shop/p/${encodeURIComponent(v.slug)}/${encodeURIComponent(productSlug)}`,
          "0.8",
          "weekly",
          lm
        );
      }
    }
  }
  for (const v of storefrontVendors) {
    const lm = v.lastmod || today;
    pushUrl(`${siteOrigin}/v/${encodeURIComponent(v.slug)}`, "0.95", "daily", lm);
    const matchingCategorySlugs = getCanonicalCategorySlugsForVendor(v);
    if (v.citySlug) {
      pushUrl(`${siteOrigin}/city/${encodeURIComponent(v.citySlug)}`, "0.85", "daily", lm);
      for (const catSlug of matchingCategorySlugs) {
        pushUrl(
          `${siteOrigin}/${encodeURIComponent(v.citySlug)}/${encodeURIComponent(catSlug)}`,
          "0.82",
          "weekly",
          lm
        );
      }
      const vendorLocalities = new Set(
        [v.areaSlug, ...v.serviceAreaSlugs].filter(
          (loc) => typeof loc === "string" && loc.length > 0 && loc !== v.citySlug && loc !== v.stateSlug && !STATE_NAME_SLUGS.has(loc)
        )
      );
      for (const loc of vendorLocalities) {
        for (const catSlug of matchingCategorySlugs) {
          pushUrl(
            `${siteOrigin}/${encodeURIComponent(v.citySlug)}/${encodeURIComponent(loc)}/${encodeURIComponent(catSlug)}`,
            "0.78",
            "weekly",
            lm
          );
        }
      }
    }
  }
  const xmlBody = entries.map(
    (e) => `  <url>
    <loc>${escapeXml(e.loc)}</loc>
    <lastmod>${escapeXml(e.lastmod)}</lastmod>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlBody}
</urlset>
`;
}

// api/seo.ts
var SITE_ORIGIN = "https://www.findmybites.com";
var DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-cover.png`;
var DEFAULT_OG_IMAGE_ALT = "FindMyBites Hyderabad - Custom Cakes, Catering & Party Vendors";
var DEFAULT_CONTACT_EMAIL = "hello@findmybites.com";
var DEFAULT_CONTACT_PHONE = "+91 90526 81374";
var LEGAL_ENTITY_NAME = "JOSHUASUSHEEL KUMAR GOWADA";
var MEDIA_BUCKET2 = "marketplace-media";
var BOXBITE_CATALOG_OBJECT = "box-and-bite/catalog.json";
var COUNTRY_ISO = {
  India: "IN",
  "Dubai / UAE": "AE",
  "Sri Lanka": "LK",
  Pakistan: "PK",
  Bangladesh: "BD",
  Nepal: "NP"
};
var COUNTRY_CURRENCY = {
  India: { code: "INR", rate: 84, symbol: "\u20B9" },
  "Dubai / UAE": { code: "AED", rate: 3.67, symbol: "AED " },
  "Sri Lanka": { code: "LKR", rate: 295, symbol: "LKR " },
  Pakistan: { code: "PKR", rate: 278, symbol: "PKR " },
  Bangladesh: { code: "BDT", rate: 119, symbol: "\u09F3" },
  Nepal: { code: "NPR", rate: 134, symbol: "NPR " }
};
var UPPERCASE_WORDS = /* @__PURE__ */ new Set(["kphb", "ncr", "hsr", "jp", "btm", "dlf", "omr", "hitec", "upi", "qr", "dj", "djs", "av", "nye"]);
var STATE_NAME_SLUGS2 = /* @__PURE__ */ new Set([
  "telangana",
  "andhra-pradesh",
  "karnataka",
  "maharashtra",
  "tamil-nadu",
  "delhi",
  "kerala",
  "west-bengal",
  "gujarat",
  "rajasthan",
  "uttar-pradesh",
  "madhya-pradesh",
  "punjab",
  "haryana",
  "bihar",
  "odisha",
  "assam",
  "goa",
  "india"
]);
var CANONICAL_CATEGORY_ALIAS = {
  "birthday-cakes": "custom-cakes",
  "custom-birthday-cakes": "custom-cakes",
  "cakes-near-me": "custom-cakes",
  "christmas-plum-cakes": "christmas-cakes",
  "plum-cakes": "christmas-cakes",
  "brownies-near-me": "brownies"
};
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}
function slugifySegment(raw) {
  return raw.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function formatWord(w) {
  const lower = w.toLowerCase();
  if (!lower) return "";
  if (lower === "and" || lower === "&") return "&";
  if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
function humanizeSlug(slug) {
  return slug.split("-").filter(Boolean).map((w) => formatWord(w)).join(" ").replace(/\s+&\s+/g, " & ");
}
function titleCasePlace(raw) {
  const clean = raw.trim();
  if (!clean) return "";
  return clean.split(/(\s+|\/|-)/).map((part) => {
    if (!part || /^(\s+|\/|-)$/.test(part)) return part;
    const lower = part.toLowerCase();
    if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
    if (lower === "and" || lower === "&") return "&";
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join("");
}
function trimAtWordBoundary(raw, maxLen) {
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  const slice = normalized.slice(0, maxLen + 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : normalized.slice(0, maxLen);
  return cut.replace(/[\s,|–\-·:;]+$/, "").trim();
}
function buildSafeTitle(primary, brand = "FindMyBites") {
  const suffix = ` | ${brand}`;
  const full = `${primary.trim()}${suffix}`;
  if (full.length <= 60) return full;
  const maxPrimary = 60 - suffix.length;
  if (maxPrimary >= 20) {
    return `${trimAtWordBoundary(primary, maxPrimary)}${suffix}`;
  }
  return trimAtWordBoundary(primary, 60);
}
function buildSafeDescription(raw) {
  return trimAtWordBoundary(raw, 155);
}
function formatPriceRangeForCountry(priceTier, country) {
  const count = Math.max(1, Math.min(4, (priceTier || "$$").length));
  if (country === "India") return "\u20B9".repeat(count);
  if (country === "Bangladesh") return "\u09F3".repeat(count);
  return "$".repeat(count);
}
var DEFAULT_COMMISSION_POLICY_TEXT2 = "No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.";
var DEMO_VENDOR_SLUGS2 = /* @__PURE__ */ new Set([
  "saffron-crumb-mumbai",
  "saffron-crumb-atelier-mumbai",
  "saffron-crumb",
  "royal-chaat-live-delhi",
  "chaat-royal-live-delhi",
  "chaat-royal-live",
  "botanical-bar-dubai",
  "marigold-decor-dubai",
  "velvet-petal-decor-dubai",
  "velvet-petal-decor",
  "festive-hamper-bengaluru",
  "ceylon-feast-colombo",
  "cinnamon-coast-caterers-colombo",
  "cinnamon-coast-caterers",
  "lahore-shahi-caterers",
  "shahi-tandoor-lahore",
  "dhaka-velvet-bakes",
  "himalayan-bloom-kathmandu",
  "marigold-house-kathmandu",
  "pulse-nights-mumbai",
  "karachi-sweet-home-baker",
  "colombo-moments-photo",
  "pastel-pop-balloons-bengaluru",
  "pop-and-twirl-balloons-bengaluru",
  "pop-twirl-balloons",
  "qasr-dates-mithai-dubai",
  "oasis-mocktail-cart-dubai",
  "oasis-mocktail-cart",
  "chhatarpur-villa-lawns-delhi",
  "spin360-booths-mumbai"
]);
function isDemoVendorKey(raw) {
  const clean = raw.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  return Boolean(clean && DEMO_VENDOR_SLUGS2.has(clean));
}
var PARTY_CATEGORY_SLUGS = /* @__PURE__ */ new Set([
  "wedding-and-party-decor",
  "balloon-and-theme-birthday-decor",
  "event-and-wedding-planners",
  "djs-sound-and-live-bands",
  "photographers-and-videographers",
  "venues-farmhouses-and-villas",
  "photo-booths-and-360-spinners",
  "kids-entertainment-and-mascots",
  "anchors-emcees-and-performers",
  "makeup-hair-and-mehendi-artists",
  "event-rentals-furniture-and-tents",
  "lighting-av-and-cold-fireworks"
]);
var NON_BAKER_FOOD_SLUGS = /* @__PURE__ */ new Set([
  "catering-services",
  "live-counters-and-food-stalls",
  "bar-mocktails-and-beverage-carts",
  "snack-boxes-and-party-platters",
  "mithai-chocolatiers-and-dates",
  "gifting-hampers-and-return-favors"
]);
function isPartyCategorySlug(slug) {
  if (!slug) return false;
  if (PARTY_CATEGORY_SLUGS.has(slug)) return true;
  if (slug.includes("party-platters") || slug.includes("catering")) return false;
  return /(wedding-and-party|balloon|event-and-wedding|event-planner|wedding-planner|djs-|sound-and-live|photographer|videographer|venue|farmhouse|photo-booth|360-spinner|kids-entertainment|mascot|anchor|emcee|makeup|mehendi|event-rental|tent|lighting|cold-firework|decor)/.test(
    slug
  );
}
function isBakeryCategoryName(cat) {
  const lower = cat.toLowerCase();
  return lower.includes("baker") || lower.includes("cake") || lower.includes("dessert");
}
function getVendorAllCategoryNames(v) {
  const out = /* @__PURE__ */ new Set([v.category]);
  for (const extra of v.extraCategories) {
    if (extra.trim()) out.add(extra.trim());
  }
  return Array.from(out);
}
function isVendorBaker(v) {
  return getVendorAllCategoryNames(v).some((c) => isBakeryCategoryName(c));
}
function hasCustomPhoto2(vendor) {
  return Boolean(vendor.image) && !vendor.image.includes("cat-bakers.png") && !vendor.image.includes("images.unsplash.com/photo-1578985545062");
}
function isIndexableVendor(vendor) {
  return !vendor.isDemo && vendor.products.length > 0 && hasCustomPhoto2(vendor);
}
function extractExtraCategories2(customLinks) {
  if (!Array.isArray(customLinks)) return [];
  for (const item of customLinks) {
    if (item && typeof item === "object" && item.id === "__fmb_extra_categories__" && Array.isArray(item.categories)) {
      return item.categories.map((c) => String(c || "").trim()).filter(Boolean);
    }
  }
  return [];
}
function extractShopVisibility2(customLinks) {
  if (!Array.isArray(customLinks)) return "selected_items";
  for (const item of customLinks) {
    if (item && typeof item === "object" && item.id === "__fmb_ordering_config__") {
      const cfg = item.config;
      if (cfg?.shopVisibility === "hide_all") return "hide_all";
    }
  }
  return "selected_items";
}
function parseSupabaseVendor(row) {
  const slug = typeof row.slug === "string" ? row.slug.trim() : "";
  const name = typeof row.name === "string" ? row.name.trim() : "";
  if (!slug || !name) return null;
  const marketplace = row.marketplace === "party" ? "party" : "food";
  const rawProducts = Array.isArray(row.products) ? row.products : [];
  const products = [];
  for (const item of rawProducts) {
    if (!item || typeof item !== "object") continue;
    const p = item;
    const rawVariants = Array.isArray(p.variants) ? p.variants : void 0;
    const variants = rawVariants?.map((v) => {
      if (!v || typeof v !== "object") return null;
      const vr = v;
      return {
        priceUsd: typeof vr.priceUsd === "number" && Number.isFinite(vr.priceUsd) ? vr.priceUsd : void 0,
        label: typeof vr.label === "string" ? vr.label.trim() : void 0,
        serves: typeof vr.serves === "string" ? vr.serves.trim() : void 0
      };
    }).filter((v) => v !== null);
    const rawItemType = p.itemType;
    const itemType = rawItemType === "product" || rawItemType === "menu_item" || rawItemType === "package" ? rawItemType : void 0;
    products.push({
      id: typeof p.id === "string" ? p.id.trim() : "",
      name: typeof p.name === "string" ? p.name.trim() : "",
      description: typeof p.description === "string" ? p.description.trim() : "",
      priceUsd: typeof p.priceUsd === "number" && Number.isFinite(p.priceUsd) && p.priceUsd > 0 ? p.priceUsd : 0,
      serves: typeof p.serves === "string" && p.serves.trim() ? p.serves.trim() : void 0,
      unitType: typeof p.unitType === "string" && p.unitType.trim() ? p.unitType.trim() : void 0,
      variants: variants && variants.length > 0 ? variants : void 0,
      inStock: p.inStock === false ? false : true,
      image: typeof p.image === "string" && p.image.trim() ? p.image.trim() : void 0,
      menuSection: typeof p.menuSection === "string" && p.menuSection.trim() ? p.menuSection.trim() : void 0,
      builderSection: typeof p.builderSection === "string" && p.builderSection.trim() ? p.builderSection.trim() : void 0,
      isPackage: p.isPackage === true ? true : void 0,
      minOrderQty: typeof p.minOrderQty === "number" && Number.isFinite(p.minOrderQty) && p.minOrderQty > 0 ? Math.round(p.minOrderQty) : void 0,
      showInShop: typeof p.showInShop === "boolean" ? p.showInShop : void 0,
      itemType,
      adminHiddenFromShop: p.adminHiddenFromShop === true ? true : void 0,
      adminHiddenReason: typeof p.adminHiddenReason === "string" && p.adminHiddenReason.trim() ? p.adminHiddenReason.trim() : void 0,
      adminFeaturedInShop: p.adminFeaturedInShop === true ? true : void 0
    });
  }
  const city = typeof row.city === "string" && row.city.trim() ? titleCasePlace(row.city) : "Hyderabad";
  const rawArea = typeof row.area === "string" && row.area.trim() ? row.area.trim() : city;
  const area = titleCasePlace(rawArea);
  const serviceAreas = Array.isArray(row.service_areas) ? row.service_areas.filter((s) => typeof s === "string" && s.trim().length > 0).map((s) => titleCasePlace(s)) : [];
  const specialties = Array.isArray(row.specialties) ? row.specialties.filter((s) => typeof s === "string" && s.trim().length > 0) : [];
  const extraCategories = extractExtraCategories2(row.custom_links);
  const rawStarting = typeof row.starting_price_usd === "number" && Number.isFinite(row.starting_price_usd) && row.starting_price_usd > 0 ? row.starting_price_usd : 0;
  const pricedProducts = products.map((p) => p.priceUsd).filter((n) => n > 0);
  const startingPriceUsd = rawStarting > 0 ? rawStarting : pricedProducts.length > 0 ? Math.min(...pricedProducts) : 0;
  return {
    slug,
    bioHandle: typeof row.bio_handle === "string" && row.bio_handle.trim() ? row.bio_handle.trim() : slug,
    name,
    category: typeof row.category === "string" && row.category.trim() ? row.category.trim() : marketplace === "party" ? "Event & Wedding Planners" : "Bakers & Cakes",
    extraCategories,
    marketplace,
    city,
    state: typeof row.state === "string" && row.state.trim() ? titleCasePlace(row.state) : "Telangana",
    country: typeof row.country === "string" && row.country.trim() ? row.country.trim() : "India",
    area,
    serviceAreas,
    specialties,
    lat: typeof row.lat === "number" ? row.lat : 17.385,
    lng: typeof row.lng === "number" ? row.lng : 78.4867,
    whatsappNumber: typeof row.whatsapp_number === "string" ? row.whatsapp_number : "",
    priceTier: typeof row.price_tier === "string" ? row.price_tier : "$$",
    startingPriceUsd,
    rating: (typeof row.review_count === "number" ? row.review_count : 0) > 0 && typeof row.rating === "number" ? row.rating : 0,
    reviewCount: typeof row.review_count === "number" ? row.review_count : 0,
    verified: row.verified === true,
    tagline: typeof row.tagline === "string" ? row.tagline.trim() : "",
    description: typeof row.description === "string" ? row.description.trim() : "",
    image: typeof row.image === "string" ? row.image.trim() : "",
    seoTitle: typeof row.seo_title === "string" && row.seo_title.trim() ? row.seo_title.trim() : void 0,
    seoDescription: typeof row.seo_description === "string" && row.seo_description.trim() ? row.seo_description.trim() : void 0,
    seoKeywords: typeof row.seo_keywords === "string" && row.seo_keywords.trim() ? row.seo_keywords.trim() : void 0,
    googleMapsUrl: typeof row.google_maps_url === "string" && row.google_maps_url.trim() ? row.google_maps_url.trim() : void 0,
    instagramUrl: typeof row.instagram_url === "string" && row.instagram_url.trim() ? row.instagram_url.trim() : void 0,
    isDemo: row.is_demo === true || row.isDemo === true || isDemoVendorKey(slug) || typeof row.bio_handle === "string" && isDemoVendorKey(row.bio_handle),
    shopVisibility: extractShopVisibility2(row.custom_links),
    products
  };
}
function getSupabaseEnv() {
  const supaUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supaUrl || !supaKey) return null;
  return { supaUrl, supaKey };
}
async function queryActiveVendors(options) {
  const env = getSupabaseEnv();
  if (!env) return [];
  if (options?.fieldPath && options.value) {
    const params = new URLSearchParams({
      select: "*",
      status: "eq.active",
      limit: "2"
    });
    const column = options.fieldPath === "bioHandle" ? "bio_handle" : options.fieldPath;
    params.set(column, `eq.${options.value}`);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(`${env.supaUrl}/rest/v1/vendors?${params.toString()}`, {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (!resp.ok) return [];
      const rows = await resp.json();
      return rows.map(parseSupabaseVendor).filter((v) => Boolean(v));
    } catch {
      return [];
    }
  }
  const pageSize = 200;
  const maxPages = 10;
  const out = [];
  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      select: "*",
      status: "eq.active",
      order: "updated_at.desc",
      limit: String(pageSize),
      offset: String(page * pageSize)
    });
    if (options?.cityFilter) {
      const cleanCity = options.cityFilter.replace(/[*(),]/g, "").trim();
      if (cleanCity) {
        if (cleanCity.toLowerCase() === "secunderabad") {
          params.set("or", "(city.ilike.*secunderabad*,city.ilike.*hyderabad*)");
        } else {
          params.set("city", `ilike.*${cleanCity}*`);
        }
      }
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(`${env.supaUrl}/rest/v1/vendors?${params.toString()}`, {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (!resp.ok) break;
      const rows = await resp.json();
      for (const r of rows) {
        const parsed = parseSupabaseVendor(r);
        if (parsed) out.push(parsed);
      }
      if (rows.length < pageSize) break;
    } catch {
      break;
    }
  }
  return out;
}
async function fetchSiteContactAndPayment() {
  const defaults = {
    contactEmail: DEFAULT_CONTACT_EMAIL,
    contactPhone: DEFAULT_CONTACT_PHONE,
    razorpayLive: false,
    commissionPolicyText: DEFAULT_COMMISSION_POLICY_TEXT2
  };
  const env = getSupabaseEnv();
  if (!env) return defaults;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3e3);
    const resp = await fetch(
      `${env.supaUrl}/rest/v1/site_settings?select=id,promo_enabled,site_title,site_description&id=in.(contact_info,payment_controls,commission_controls)`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return defaults;
    const rows = await resp.json();
    const contactRow = rows.find((r) => r.id === "contact_info");
    const payRow = rows.find((r) => r.id === "payment_controls");
    const commRow = rows.find((r) => r.id === "commission_controls");
    return {
      contactEmail: typeof contactRow?.site_title === "string" && contactRow.site_title.trim() ? contactRow.site_title.trim() : DEFAULT_CONTACT_EMAIL,
      contactPhone: typeof contactRow?.site_description === "string" && contactRow.site_description.trim() ? contactRow.site_description.trim() : DEFAULT_CONTACT_PHONE,
      razorpayLive: Boolean(payRow?.promo_enabled),
      commissionPolicyText: typeof commRow?.site_description === "string" && commRow.site_description.trim() ? commRow.site_description.trim() : DEFAULT_COMMISSION_POLICY_TEXT2
    };
  } catch {
    return defaults;
  }
}
async function fetchPublicMysteryBoxPackages() {
  const env = getSupabaseEnv();
  if (!env) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `${env.supaUrl}/rest/v1/mystery_box_packages?select=id,payload`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const rows = await resp.json();
    const pkgs = [];
    for (const r of rows) {
      const p = r.payload;
      if (!p || p.isActive === false || p.active === false) continue;
      const name = typeof p.name === "string" ? p.name.trim() : "";
      const priceInr = typeof p.priceInr === "number" && p.priceInr > 0 ? Math.round(p.priceInr) : 0;
      if (!name || !priceInr) continue;
      pkgs.push({
        name,
        tagline: typeof p.tagline === "string" ? p.tagline.trim() : "",
        description: typeof p.description === "string" ? p.description.trim() : "",
        priceInr,
        itemCount: typeof p.itemCount === "number" && p.itemCount > 0 ? p.itemCount : 0,
        estimatedRetailValueInr: typeof p.estimatedRetailValueInr === "number" && p.estimatedRetailValueInr > 0 ? Math.round(p.estimatedRetailValueInr) : 0
      });
    }
    return pkgs.sort((a, b) => a.priceInr - b.priceInr);
  } catch {
    return [];
  }
}
async function fetchPublicBoxBiteProducts() {
  const env = getSupabaseEnv();
  if (!env) return [];
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `${env.supaUrl}/storage/v1/object/${MEDIA_BUCKET2}/${BOXBITE_CATALOG_OBJECT}`,
      {
        headers: { apikey: env.supaKey, Authorization: `Bearer ${env.supaKey}` },
        signal: controller.signal
      }
    );
    clearTimeout(timeout);
    if (!resp.ok) return [];
    const parsed = await resp.json();
    const products = Array.isArray(parsed.products) ? parsed.products : [];
    return products.filter((p) => p && p.active !== false && typeof p.name === "string" && p.name.trim()).map((p) => ({
      name: String(p.name).trim(),
      description: typeof p.description === "string" ? p.description.trim() : "",
      samplePriceInr: typeof p.samplePriceInr === "number" && p.samplePriceInr > 0 ? Math.round(p.samplePriceInr) : void 0,
      bulkStartingPriceInr: typeof p.bulkStartingPriceInr === "number" && p.bulkStartingPriceInr > 0 ? Math.round(p.bulkStartingPriceInr) : void 0,
      minOrderQty: typeof p.minOrderQty === "number" && p.minOrderQty > 0 ? Math.round(p.minOrderQty) : void 0
    }));
  } catch {
    return [];
  }
}
function safePublicImage(img) {
  const trimmed = img?.trim();
  if (!trimmed || trimmed.startsWith("data:")) return DEFAULT_OG_IMAGE;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed;
  return `${SITE_ORIGIN}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}
function buildServesCuisine(vendor) {
  const out = /* @__PURE__ */ new Set();
  const lower = vendor.category.toLowerCase();
  if (lower.includes("baker") || lower.includes("cake")) {
    out.add("Bakery");
    out.add("Desserts");
  } else if (lower.includes("catering") || lower.includes("counter")) {
    out.add("Indian Catering");
  } else {
    out.add(vendor.category);
  }
  for (const s of vendor.specialties.slice(0, 4)) {
    if (s.trim()) out.add(s.trim());
  }
  return Array.from(out);
}
function buildVendorCatalogHaystack(v) {
  return [
    v.name,
    v.category,
    ...v.extraCategories,
    ...v.specialties,
    v.tagline,
    v.description,
    ...v.products.map((p) => `${p.name} ${p.description}`)
  ].join(" ").toLowerCase();
}
function vendorMatchesLocality(v, localitySlug) {
  if (!localitySlug) return true;
  if (STATE_NAME_SLUGS2.has(localitySlug)) return false;
  const locClean = localitySlug.replace(/-/g, " ");
  const areaSlug = slugifySegment(v.area);
  if (areaSlug === localitySlug || v.area.toLowerCase().includes(locClean)) return true;
  return v.serviceAreas.some((sa) => {
    const saSlug = slugifySegment(sa);
    if (STATE_NAME_SLUGS2.has(saSlug)) return false;
    return saSlug === localitySlug || sa.toLowerCase().includes(locClean);
  });
}
function vendorMatchesCategorySlug(v, catSlug) {
  if (!catSlug) return true;
  const effectiveSlug = CANONICAL_CATEGORY_ALIAS[catSlug] || catSlug;
  const allCatSlugs = getVendorAllCategoryNames(v).map(slugifySegment);
  if (effectiveSlug === "christmas-cakes") {
    return isVendorBaker(v);
  }
  const haystack = buildVendorCatalogHaystack(v);
  if (effectiveSlug === "eggless-cakes") {
    return isVendorBaker(v) && /\b(eggless|egg-free|egg free|without egg)\b/.test(haystack);
  }
  if (effectiveSlug === "bento-cakes") {
    return isVendorBaker(v) && /\bbento\b/.test(haystack);
  }
  if (effectiveSlug === "brownies") {
    return v.marketplace === "food" && /\bbrownie(s)?\b/.test(haystack);
  }
  if (effectiveSlug === "wedding-cakes") {
    return isVendorBaker(v) && /\bwedding\b/.test(haystack);
  }
  if (effectiveSlug === "cupcakes-and-desserts") {
    return v.marketplace === "food" && /\b(cupcake|cheesecake|jar cake|mousse|tart|fudge|dessert)\b/.test(haystack);
  }
  if (effectiveSlug === "bakers-and-cakes" || effectiveSlug === "home-bakers" || effectiveSlug === "custom-cakes") {
    return isVendorBaker(v);
  }
  if (allCatSlugs.includes(effectiveSlug)) return true;
  const firstToken = effectiveSlug.split("-")[0];
  if (firstToken && firstToken.length > 3) {
    return allCatSlugs.some((c) => c.includes(effectiveSlug) || c.startsWith(firstToken));
  }
  return false;
}
function buildActiveFooterHtml(indexableVendors, contact, isParty = false) {
  const cityMap = /* @__PURE__ */ new Map();
  const hydCatMap = /* @__PURE__ */ new Map();
  for (const v of indexableVendors) {
    const cSlug = slugifySegment(v.city);
    if (cSlug && !STATE_NAME_SLUGS2.has(cSlug)) {
      cityMap.set(cSlug, titleCasePlace(v.city));
    }
    if (cSlug === "hyderabad") {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug) hydCatMap.set(catSlug, catName);
      }
      if (isVendorBaker(v)) {
        hydCatMap.set("custom-cakes", "Custom Cakes");
        hydCatMap.set("home-bakers", "Home Bakers");
        hydCatMap.set("christmas-cakes", "Christmas Cakes");
      }
    }
  }
  const cityLinks = Array.from(cityMap.entries()).map(
    ([slug, label]) => `<a href="${SITE_ORIGIN}/city/${encodeURIComponent(slug)}">${escapeHtml(label)}</a>`
  ).join(" \xB7 ");
  const hydCatLinks = Array.from(hydCatMap.entries()).map(
    ([slug, label]) => `<a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(slug)}">${escapeHtml(label)} in Hyderabad</a>`
  ).join(" \xB7 ");
  const phoneDigits = contact.contactPhone.replace(/[^\d+]/g, "");
  return `<footer style="margin-top:40px;padding-top:16px;border-top:1px solid #e5e7eb;font-size:13px;color:#555;">
    <nav aria-label="Active Hyderabad Categories and Pages">
      ${cityLinks ? `<p><strong>Active Cities:</strong> ${cityLinks}</p>` : ""}
      ${hydCatLinks ? `<p><strong>Hyderabad Categories:</strong> ${hydCatLinks}</p>` : ""}
      <p><strong>Explore FindMyBites:</strong>
        <a href="${SITE_ORIGIN}/shop">Shop Products &amp; Packages</a> \xB7
        <a href="${SITE_ORIGIN}/mystery-boxes">Mystery Gift Boxes</a> \xB7
        <a href="${SITE_ORIGIN}/box-and-bite">BOX &amp; BITE Corporate Gifting</a> \xB7
        <a href="${SITE_ORIGIN}/for-bakers">For Bakers &amp; Decorators (Free Store)</a>
      </p>
      <p><strong>Legal &amp; Support:</strong>
        <a href="${SITE_ORIGIN}/about">About Us</a> \xB7
        <a href="${SITE_ORIGIN}/contact">Contact Us</a> \xB7
        <a href="${SITE_ORIGIN}/terms">Terms &amp; Conditions</a> \xB7
        <a href="${SITE_ORIGIN}/privacy">Privacy Policy</a> \xB7
        <a href="${SITE_ORIGIN}/refund-policy">Refund &amp; Cancellation Policy</a> \xB7
        <a href="${SITE_ORIGIN}/shipping-policy">Shipping &amp; Delivery Policy</a>
      </p>
    </nav>
    <p><strong>${isParty ? "PimpMyParty by FindMyBites" : "FindMyBites"}</strong> \xB7 Operated by ${escapeHtml(LEGAL_ENTITY_NAME)} (Hyderabad, Telangana, India) \xB7 <a href="mailto:${escapeHtml(contact.contactEmail)}">${escapeHtml(contact.contactEmail)}</a> \xB7 <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact.contactPhone)}</a></p>
  </footer>`;
}
function renderHtml(params) {
  const jsonLdTags = params.jsonLdList.map((schema) => `<script type="application/ld+json">${safeJsonLd(schema)}</script>`).join("\n  ");
  const isParty = Boolean(params.isParty);
  const robotsContent = params.robotsContent || (params.noIndex ? "noindex, nofollow" : "index, follow, max-image-preview:large");
  const siteName = isParty ? "PimpMyParty by FindMyBites" : "FindMyBites";
  const brandColor = isParty ? "#db2777" : "#d95b16";
  const headerText = isParty ? "PimpMyParty by FindMyBites \u2014 Hyderabad Event & Party Vendors" : "FindMyBites Hyderabad \u2014 Home Bakers, Catering & Party Vendors";
  const resolvedOgImage = params.ogImage || DEFAULT_OG_IMAGE;
  const resolvedOgImageAlt = params.ogImageAlt && resolvedOgImage !== DEFAULT_OG_IMAGE ? params.ogImageAlt : DEFAULT_OG_IMAGE_ALT;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
  <meta name="description" content="${escapeHtml(params.description)}" />
  <meta name="keywords" content="${escapeHtml(params.keywords)}" />
  <meta name="robots" content="${robotsContent}" />
  <link rel="canonical" href="${escapeHtml(params.canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(siteName)}" />
  <meta property="og:title" content="${escapeHtml(params.title)}" />
  <meta property="og:description" content="${escapeHtml(params.description)}" />
  <meta property="og:url" content="${escapeHtml(params.canonical)}" />
  <meta property="og:image" content="${escapeHtml(resolvedOgImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(resolvedOgImageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(params.title)}" />
  <meta name="twitter:description" content="${escapeHtml(params.description)}" />
  <meta name="twitter:image" content="${escapeHtml(resolvedOgImage)}" />
  <meta name="twitter:image:alt" content="${escapeHtml(resolvedOgImageAlt)}" />
  ${jsonLdTags}
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#111;line-height:1.6;">
  <header style="padding-bottom:14px;border-bottom:1px solid #e5e7eb;margin-bottom:18px;">
    <a href="${SITE_ORIGIN}/" style="font-weight:800;text-decoration:none;color:${brandColor};font-size:18px;">${escapeHtml(headerText)}</a>
  </header>
  ${params.breadcrumbsHtml}
  <main>
    <h1>${escapeHtml(params.h1)}</h1>
    <p>${escapeHtml(params.introParagraph)}</p>
    ${params.bodyHtml}
  </main>
  ${params.footerHtml}
</body>
</html>`;
}
function safeDecodeSegment(raw) {
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}
function renderVendorListItemHtml(v) {
  const curr = COUNTRY_CURRENCY[v.country] || COUNTRY_CURRENCY.India;
  const priceText = v.startingPriceUsd > 0 ? ` \xB7 From ${escapeHtml(curr.symbol)}${Math.round(v.startingPriceUsd * curr.rate).toLocaleString("en-IN")}` : "";
  const verifiedBadge = v.verified ? " \xB7 Verified" : "";
  const areaLabel = v.area && v.area.toLowerCase() !== v.city.toLowerCase() ? `${v.area}, ${v.city}` : v.city;
  return `<li style="margin-bottom:12px;">
    <a href="${SITE_ORIGIN}/v/${encodeURIComponent(v.slug)}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(v.name)}</a>
    <span> \u2014 ${escapeHtml(v.category)} in ${escapeHtml(areaLabel)}${priceText}${verifiedBadge}</span>
    ${v.tagline ? `<p style="margin:4px 0 0;color:#444;font-size:14px;">${escapeHtml(v.tagline)}</p>` : ""}
  </li>`;
}
async function handler(req, res) {
  const rawPathParam = req.query?.path;
  const rawPath = Array.isArray(rawPathParam) ? rawPathParam[0] || "" : rawPathParam || "";
  const cleanPath = rawPath.replace(/^\/+|\/+$/g, "").slice(0, 180);
  const segments = cleanPath ? cleanPath.split("/").map(safeDecodeSegment) : [];
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
  if (segments.length === 0) {
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const hydVendors = indexable.filter((v) => slugifySegment(v.city) === "hyderabad");
    const hydCategories = /* @__PURE__ */ new Map();
    const hydLocalities = /* @__PURE__ */ new Map();
    for (const v of hydVendors) {
      for (const catName of getVendorAllCategoryNames(v)) {
        const catSlug = slugifySegment(catName);
        if (catSlug) hydCategories.set(catSlug, catName);
      }
      if (isVendorBaker(v)) {
        hydCategories.set("custom-cakes", "Custom Cakes");
        hydCategories.set("home-bakers", "Home Bakers");
        hydCategories.set("christmas-cakes", "Christmas Cakes");
      }
      const areaSlug = slugifySegment(v.area);
      const primaryCatSlug = isVendorBaker(v) ? "custom-cakes" : slugifySegment(v.category);
      if (areaSlug && areaSlug !== "hyderabad" && !STATE_NAME_SLUGS2.has(areaSlug) && primaryCatSlug) {
        if (!hydLocalities.has(areaSlug)) {
          hydLocalities.set(areaSlug, {
            label: v.area,
            catSlug: primaryCatSlug,
            catLabel: isVendorBaker(v) ? "Custom Cakes" : v.category
          });
        }
      }
    }
    const homepageFaqs = [
      {
        question: "How does ordering on FindMyBites Hyderabad work?",
        answer: `Browse local home bakers, caterers, snack box kitchens, and event vendors in Hyderabad, view their menus and photos, and enquire or order on FindMyBites. ${contact2.commissionPolicyText}`
      },
      {
        question: "How do fees and commissions work on FindMyBites?",
        answer: contact2.commissionPolicyText
      },
      {
        question: "Can Hyderabad home bakers and party decorators list their business for free?",
        answer: `Yes. Any Hyderabad home baker, caterer, or decorator can create a free storefront with a bio-link, free QR poster, and up to 10 products. ${contact2.commissionPolicyText}`
      }
    ];
    const vendorsHtml = hydVendors.length ? `<section><h2>Active Hyderabad Bakers, Caterers &amp; Party Vendors</h2><ul style="padding-left:18px;">${hydVendors.map(renderVendorListItemHtml).join("")}</ul></section>` : "";
    const categoriesHtml = hydCategories.size ? `<section><h2>Browse Hyderabad Categories</h2><ul style="padding-left:18px;">${Array.from(
      hydCategories.entries()
    ).map(
      ([slug, label]) => `<li><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(slug)}">${escapeHtml(label)} in Hyderabad</a></li>`
    ).join("")}</ul></section>` : "";
    const localitiesHtml = hydLocalities.size ? `<section><h2>Hyderabad Neighbourhoods with Active Listings</h2><ul style="padding-left:18px;">${Array.from(
      hydLocalities.entries()
    ).map(
      ([locSlug, info]) => `<li><a href="${SITE_ORIGIN}/hyderabad/${encodeURIComponent(locSlug)}/${encodeURIComponent(info.catSlug)}">${escapeHtml(info.catLabel)} in ${escapeHtml(info.label)}, Hyderabad</a></li>`
    ).join("")}<li><a href="${SITE_ORIGIN}/city/hyderabad">All Hyderabad Vendors</a></li></ul></section>` : `<section><h2>Explore Hyderabad</h2><p><a href="${SITE_ORIGIN}/city/hyderabad">Browse all Hyderabad listings</a></p></section>`;
    const coreLinksHtml = `<section><h2>Gifting &amp; For Vendors</h2><ul style="padding-left:18px;">
      <li><a href="${SITE_ORIGIN}/mystery-boxes">Curated Mystery Gift Boxes in Hyderabad</a></li>
      <li><a href="${SITE_ORIGIN}/box-and-bite">BOX &amp; BITE Corporate Gifting &amp; Snack Boxes</a></li>
      <li><a href="${SITE_ORIGIN}/for-bakers">Free Website &amp; WhatsApp Ordering for Bakers and Decorators</a></li>
    </ul></section>`;
    const faqHtml2 = `<section style="margin-top:24px;"><h2>Frequently Asked Questions</h2>${homepageFaqs.map((f) => `<h3 style="margin-bottom:4px;">${escapeHtml(f.question)}</h3><p style="margin-top:0;">${escapeHtml(f.answer)}</p>`).join("")}</section>`;
    const phoneDigits = contact2.contactPhone.replace(/[^\d+]/g, "");
    const html2 = renderHtml({
      title: "FindMyBites Hyderabad | Custom Cakes, Catering & Decor",
      description: buildSafeDescription(
        `Order custom cakes, Christmas boxes, party catering and decor from local home bakers and vendors in Hyderabad. ${contact2.commissionPolicyText}`
      ),
      keywords: "custom cakes Hyderabad, home bakers Hyderabad, party catering Hyderabad, Christmas cakes Hyderabad, FindMyBites",
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: "",
      h1: "Custom Cakes, Christmas Boxes, Party Catering & Decor in Hyderabad",
      introParagraph: `Order from local home bakers, caterers, snack box kitchens, and celebration vendors in Hyderabad & Secunderabad. ${contact2.commissionPolicyText}`,
      bodyHtml: `${vendorsHtml}${categoriesHtml}${localitiesHtml}${coreLinksHtml}${faqHtml2}`,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "FindMyBites",
          legalName: LEGAL_ENTITY_NAME,
          url: `${SITE_ORIGIN}/`,
          logo: `${SITE_ORIGIN}/pwa-512x512.png`,
          email: contact2.contactEmail,
          telephone: phoneDigits,
          address: {
            "@type": "PostalAddress",
            addressLocality: "Hyderabad",
            addressRegion: "Telangana",
            addressCountry: "IN"
          },
          areaServed: { "@type": "City", name: "Hyderabad" },
          sameAs: [`https://wa.me/${phoneDigits.replace(/[^\d]/g, "")}`]
        },
        {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "FindMyBites",
          url: `${SITE_ORIGIN}/`,
          potentialAction: {
            "@type": "SearchAction",
            target: `${SITE_ORIGIN}/?q={search_term_string}`,
            "query-input": "required name=search_term_string"
          }
        },
        {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: homepageFaqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer }
          }))
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  const singlePageSlug = segments.length === 1 ? segments[0] : "";
  if (singlePageSlug === "mystery-boxes") {
    const [packages, allActive2, contact2] = await Promise.all([
      fetchPublicMysteryBoxPackages(),
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const minPkg = packages.length > 0 ? packages[0].priceInr : 0;
    const pkgHtml = packages.length ? `<section><h2>Available Mystery Box Packages</h2><div style="display:grid;gap:12px;">${packages.map(
      (p) => `<article style="border:1px solid #e5e7eb;padding:14px;border-radius:10px;"><h3>${escapeHtml(p.name)} \u2014 \u20B9${p.priceInr.toLocaleString("en-IN")}</h3>${p.tagline ? `<p><strong>${escapeHtml(p.tagline)}</strong></p>` : ""}${p.description ? `<p>${escapeHtml(p.description)}</p>` : ""}${p.itemCount > 0 ? `<p>Includes ${p.itemCount} curated bakery &amp; treat surprises from local Hyderabad makers.</p>` : ""}</article>`
    ).join("")}</div></section>` : `<section><p>Explore curated mystery dessert and gift boxes in Hyderabad on FindMyBites.</p></section>`;
    const canonical2 = `${SITE_ORIGIN}/mystery-boxes`;
    const html2 = renderHtml({
      title: buildSafeTitle("Mystery Gift Boxes in Hyderabad"),
      description: buildSafeDescription(
        minPkg > 0 ? `Order curated mystery dessert and gift boxes in Hyderabad starting from \u20B9${minPkg.toLocaleString("en-IN")}. Fresh treats from local home bakers on FindMyBites.` : "Order curated mystery dessert and gift boxes in Hyderabad filled with treats from local home bakers on FindMyBites."
      ),
      keywords: "mystery gift box Hyderabad, dessert mystery box Hyderabad, gifting Hyderabad, FindMyBites",
      canonical: canonical2,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>Mystery Boxes</span></nav>`,
      h1: "Curated Mystery Gift Boxes in Hyderabad",
      introParagraph: "Unwrap curated mystery dessert and gift boxes in Hyderabad packed with freshly made bakes and festive treats from local kitchens.",
      bodyHtml: pkgHtml,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: "Mystery Boxes", item: canonical2 }
          ]
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  if (singlePageSlug === "box-and-bite") {
    const [products, allActive2, contact2] = await Promise.all([
      fetchPublicBoxBiteProducts(),
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const catalogHtml = products.length ? `<section><h2>Curated Corporate Boxes &amp; Hampers</h2><div style="display:grid;gap:12px;">${products.map((p) => {
      const priceLine = p.bulkStartingPriceInr || p.samplePriceInr ? ` \u2014 \u20B9${(p.bulkStartingPriceInr || p.samplePriceInr).toLocaleString("en-IN")}` : "";
      const moqLine = p.minOrderQty ? ` (Minimum order: ${p.minOrderQty})` : "";
      return `<article style="border:1px solid #e5e7eb;padding:14px;border-radius:10px;"><h3>${escapeHtml(p.name)}${priceLine}</h3><p>${escapeHtml(p.description)}${escapeHtml(moqLine)}</p></article>`;
    }).join("")}</div></section>` : `<section><p>Request custom corporate snack boxes, onboarding hampers, and festive office gifting quotes in Hyderabad directly via WhatsApp.</p></section>`;
    const canonical2 = `${SITE_ORIGIN}/box-and-bite`;
    const html2 = renderHtml({
      title: buildSafeTitle("BOX & BITE Corporate Gifting Hyderabad"),
      description: buildSafeDescription(
        "Corporate gifting hampers, festive office boxes, and custom snack boxes in Hyderabad by BOX & BITE on FindMyBites. Request custom quotes on WhatsApp."
      ),
      keywords: "corporate gifting Hyderabad, snack boxes Hyderabad, festive hampers Hyderabad, BOX & BITE, FindMyBites",
      canonical: canonical2,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>BOX &amp; BITE Corporate Gifting</span></nav>`,
      h1: "BOX & BITE Corporate Gifting & Snack Boxes in Hyderabad",
      introParagraph: "Curated corporate gifting hampers, team celebration boxes, and snack boxes for offices and events across Hyderabad.",
      bodyHtml: `${catalogHtml}<p><a href="${SITE_ORIGIN}/contact">Contact our Hyderabad corporate gifting team</a></p>`,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: "BOX & BITE", item: canonical2 }
          ]
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  if (singlePageSlug === "for-bakers") {
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const phoneDigits = contact2.contactPhone.replace(/[^\d]/g, "");
    const waWaitlistHref = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
      "Hi FindMyBites, I want to list my Hyderabad bakery / business and join the Founding Vendor waitlist!"
    )}`;
    const pricingNote = contact2.razorpayLive ? `Founding Vendor plan is \u20B9199/month for the first 50 vendors (regular \u20B9299/month) with a 30-day free trial. ${contact2.commissionPolicyText}` : `Start on the Free Plan today. Online Business Plan upgrades are currently waitlist-only while live Razorpay billing is being enabled \u2014 Founding Vendor pricing (\u20B9199/mo for the first 50 vendors, regular \u20B9299/mo) can be reserved via WhatsApp waitlist. ${contact2.commissionPolicyText}`;
    const canonical2 = `${SITE_ORIGIN}/for-bakers`;
    const bodyHtml = `<section>
        <h2>Free Plan \u2014 Free Storefront &amp; QR Poster</h2>
        <p>${escapeHtml(contact2.commissionPolicyText)}</p>
        <ul>
          <li>Dedicated storefront page (<code>findmybites.com/v/your-store</code>) and shareable Bio-Link</li>
          <li>Free printable QR poster for boxes, packaging, and counter displays</li>
          <li>WhatsApp enquiry button and shareable menu for your customers</li>
          <li>List up to 10 products or packages with photos and prices</li>
          <li>Listed in Hyderabad local directory and Near Me search with your Google Maps link</li>
        </ul>
      </section>
      <section>
        <h2>Business Plan Features</h2>
        <ul>
          <li>Direct online ordering with pickup or delivery choice, date/time slots, and cake messages</li>
          <li>Custom menu, box, and plate builder for bakers and caterers</li>
          <li>UPI QR and payment link checkout (you confirm payment received) and advance payment options</li>
          <li>Order board, one-tap WhatsApp order summaries, sold-out toggles, promo codes, daily order limits, and holiday dates</li>
          <li>Unlimited products, clean QR menu, Featured badge, live store views and WhatsApp click stats, and AI product descriptions</li>
        </ul>
        <p>${escapeHtml(pricingNote)}</p>
      </section>
      <section>
        <h2>Get Started</h2>
        <p><a href="${SITE_ORIGIN}/">Open FindMyBites and tap &ldquo;List Store&rdquo; to publish your free page</a> \xB7 <a href="${escapeHtml(waWaitlistHref)}">Join the Founding Vendor Waitlist on WhatsApp</a></p>
      </section>`;
    const html2 = renderHtml({
      title: buildSafeTitle("Free Website for Hyderabad Bakers & Decorators"),
      description: buildSafeDescription(
        `Create a free storefront with QR poster, bio-link and up to 10 products for Hyderabad home bakers, caterers and decorators. ${contact2.commissionPolicyText}`
      ),
      keywords: "free website for bakers, list your bakery online free Hyderabad, sell cakes online from home Hyderabad, home baker website with WhatsApp ordering",
      canonical: canonical2,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>For Bakers &amp; Decorators</span></nav>`,
      h1: "Free website and ordering tools for Hyderabad bakers and decorators",
      introParagraph: `Publish your home bakery, catering kitchen, or party decor storefront in minutes with a shareable link and free QR poster. ${contact2.commissionPolicyText}`,
      bodyHtml,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: "For Bakers & Decorators", item: canonical2 }
          ]
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  if (singlePageSlug === "contact") {
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const phoneDigits = contact2.contactPhone.replace(/[^\d+]/g, "");
    const canonical2 = `${SITE_ORIGIN}/contact`;
    const html2 = renderHtml({
      title: buildSafeTitle("Contact FindMyBites Hyderabad"),
      description: buildSafeDescription(
        `Contact FindMyBites in Hyderabad for custom bakery orders, corporate gifting, vendor listings, or support. Email ${contact2.contactEmail} or call ${contact2.contactPhone}.`
      ),
      keywords: "contact FindMyBites, FindMyBites Hyderabad phone, FindMyBites support email",
      canonical: canonical2,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>Contact Us</span></nav>`,
      h1: "Contact FindMyBites Hyderabad",
      introParagraph: "Reach our Hyderabad team for help with custom cake orders, Mystery Boxes, BOX & BITE corporate gifting, or listing your business on FindMyBites.",
      bodyHtml: `<section>
        <h2>Business Details</h2>
        <p><strong>Brand:</strong> FindMyBites</p>
        <p><strong>Registered Merchant / Operator:</strong> ${escapeHtml(LEGAL_ENTITY_NAME)}</p>
        <p><strong>Location:</strong> Hyderabad, Telangana, India</p>
        <p><strong>Email:</strong> <a href="mailto:${escapeHtml(contact2.contactEmail)}">${escapeHtml(contact2.contactEmail)}</a></p>
        <p><strong>Phone / WhatsApp:</strong> <a href="tel:${escapeHtml(phoneDigits)}">${escapeHtml(contact2.contactPhone)}</a></p>
      </section>`,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "ContactPage",
          name: "Contact FindMyBites Hyderabad",
          url: canonical2
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  const LEGAL_PAGES = {
    about: {
      title: "About FindMyBites",
      h1: "About FindMyBites Hyderabad",
      desc: "Learn about FindMyBites \xD7 PimpMyParty \u2014 Hyderabad\u2019s local marketplace for home bakers, custom cakes, party catering, decor, and corporate gifting.",
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connects customers with independent home bakers, custom cake artists, party caterers, balloon decorators, and corporate gifting kitchens across Hyderabad and Secunderabad.</p><p>Bakers and event pros get a free one-page storefront and free printable QR menu poster. __COMMISSION_POLICY__</p>`
    },
    "about-us": {
      title: "About FindMyBites",
      h1: "About FindMyBites Hyderabad",
      desc: "Learn about FindMyBites \xD7 PimpMyParty \u2014 Hyderabad\u2019s local marketplace for home bakers, custom cakes, party catering, decor, and corporate gifting.",
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connects customers with independent home bakers, custom cake artists, party caterers, balloon decorators, and corporate gifting kitchens across Hyderabad and Secunderabad.</p><p>Bakers and event pros get a free one-page storefront and free printable QR menu poster. __COMMISSION_POLICY__</p>`
    },
    terms: {
      title: "Terms & Conditions",
      h1: "Terms & Conditions \u2014 FindMyBites",
      desc: "Terms and conditions for customers and independent food and event vendors using FindMyBites in Hyderabad.",
      body: `<p>FindMyBites (operated by ${escapeHtml(LEGAL_ENTITY_NAME)}, Hyderabad, Telangana, India) connects customers directly with independent local home bakers, caterers, and event vendors. Vendors are solely responsible for food preparation, FSSAI compliance, pricing, and delivery for orders placed directly with them.</p>`
    },
    privacy: {
      title: "Privacy Policy",
      h1: "Privacy Policy \u2014 FindMyBites",
      desc: "How FindMyBites collects, uses, and protects customer and vendor account information.",
      body: `<p>FindMyBites collects only the details needed to operate vendor storefronts, process platform orders (such as Mystery Boxes), and provide customer support. We do not sell personal data to third parties.</p>`
    },
    "refund-policy": {
      title: "Refund & Cancellation Policy",
      h1: "Refund & Cancellation Policy \u2014 FindMyBites",
      desc: "Cancellation and refund policy for direct vendor orders, Mystery Boxes, and vendor plans on FindMyBites.",
      body: `<p>For perishable made-to-order bakery and catering orders placed directly with a vendor, cancellation and refund timelines are governed by that vendor&apos;s store policy. For platform-fulfilled orders or billing questions, contact FindMyBites support.</p>`
    },
    "shipping-policy": {
      title: "Shipping & Delivery Policy",
      h1: "Shipping & Delivery Policy \u2014 FindMyBites",
      desc: "Delivery slots, local courier handoff, and kitchen pickup policy for FindMyBites Hyderabad orders.",
      body: `<p>Delivery coverage, fees, and pickup options across Hyderabad &amp; Secunderabad are set per vendor or per Mystery Box checkout slot. Always confirm delivery timing and address directly before dispatch.</p>`
    }
  };
  if (singlePageSlug && LEGAL_PAGES[singlePageSlug]) {
    const page = LEGAL_PAGES[singlePageSlug];
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexable = allActive2.filter(isIndexableVendor);
    const canonical2 = `${SITE_ORIGIN}/${singlePageSlug}`;
    const renderedBody = page.body.replace(
      "__COMMISSION_POLICY__",
      escapeHtml(contact2.commissionPolicyText)
    );
    const html2 = renderHtml({
      title: buildSafeTitle(page.title),
      description: buildSafeDescription(page.desc),
      keywords: `${page.title}, FindMyBites Hyderabad`,
      canonical: canonical2,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>${escapeHtml(page.title)}</span></nav>`,
      h1: page.h1,
      introParagraph: page.desc,
      bodyHtml: `<section>${renderedBody}<p>Support: <a href="mailto:${escapeHtml(contact2.contactEmail)}">${escapeHtml(contact2.contactEmail)}</a> \xB7 <a href="${SITE_ORIGIN}/contact">Contact Us</a></p></section>`,
      footerHtml: buildActiveFooterHtml(indexable, contact2),
      jsonLdList: [
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: page.title, item: canonical2 }
          ]
        }
      ]
    });
    res.status(200).send(html2);
    return;
  }
  if (segments[0] === "shop") {
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexableAll2 = allActive2.filter(isIndexableVendor);
    if (segments.length === 4 && segments[1] === "p") {
      const vendorSlugParam = segments[2].replace(/[^a-z0-9-]/g, "");
      const productSlugParam = segments[3];
      let vendor = allActive2.find((v) => v.slug.toLowerCase() === vendorSlugParam);
      if (!vendor && vendorSlugParam) {
        const direct = await queryActiveVendors({ fieldPath: "slug", value: vendorSlugParam });
        vendor = direct[0];
      }
      if (!vendor || vendor.isDemo || isDemoVendorKey(vendorSlugParam)) {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        const notFoundHtml = renderHtml({
          title: buildSafeTitle("Product Not Found"),
          description: buildSafeDescription(
            "This Shop product could not be found. Browse active products on FindMyBites Shop."
          ),
          keywords: "FindMyBites Shop",
          canonical: `${SITE_ORIGIN}/shop`,
          ogImage: DEFAULT_OG_IMAGE,
          breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <a href="${SITE_ORIGIN}/shop">Shop</a></nav>`,
          h1: "Product Not Found",
          introParagraph: "The Shop item you requested is not available.",
          bodyHtml: `<p><a href="${SITE_ORIGIN}/shop">Browse available items in the FindMyBites Shop</a></p>`,
          footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
          jsonLdList: [],
          noIndex: true
        });
        res.status(404).send(notFoundHtml);
        return;
      }
      const matchedProduct = vendor.products.find(
        (p) => buildShopProductSlug(p).toLowerCase() === productSlugParam || p.id && p.id.toLowerCase() === productSlugParam
      );
      const eligibility = matchedProduct ? getProductShopEligibility(vendor, matchedProduct) : null;
      if (!matchedProduct || !eligibility?.shownInShop) {
        const vendorUrl2 = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader("Cache-Control", "public, s-maxage=60");
        res.setHeader("Location", vendorUrl2);
        const redirectHtml = renderHtml({
          title: buildSafeTitle(vendor.name),
          description: buildSafeDescription(
            `This item is available on ${vendor.name}'s store page on FindMyBites.`
          ),
          keywords: `${vendor.name}, FindMyBites`,
          canonical: vendorUrl2,
          ogImage: safePublicImage(vendor.image),
          breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <a href="${vendorUrl2}">${escapeHtml(vendor.name)}</a></nav>`,
          h1: `View ${vendor.name} Storefront`,
          introParagraph: `This item is not listed in the Shop. Visit ${vendor.name}'s store page to view their full menu.`,
          bodyHtml: `<p><a href="${vendorUrl2}">Continue to ${escapeHtml(vendor.name)}</a></p>`,
          footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
          jsonLdList: [],
          noIndex: true
        });
        res.status(302).send(redirectHtml);
        return;
      }
      const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
      const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
      const formattedPrice = `${curr.symbol}${localPrice.toLocaleString("en-IN")}`;
      const displayPrice = eligibility.isPerGuest ? formatPerGuestPriceLabel(formattedPrice, matchedProduct) : formattedPrice;
      const prodCanonicalSlug = buildShopProductSlug(matchedProduct);
      const canonical2 = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(prodCanonicalSlug)}`;
      const vendorUrl = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
      const catSlug = slugifySegment(vendor.category);
      const catUrl = `${SITE_ORIGIN}/shop/category/${encodeURIComponent(catSlug)}`;
      const prodImage = safePublicImage(matchedProduct.image);
      const placeLabel = vendor.area && vendor.area.toLowerCase() !== vendor.city.toLowerCase() ? `${vendor.area}, ${vendor.city}` : vendor.city;
      const html2 = renderHtml({
        title: buildSafeTitle(`${matchedProduct.name} by ${vendor.name}`),
        description: buildSafeDescription(
          `${matchedProduct.name} (${displayPrice}) from ${vendor.name} in ${placeLabel}. ${matchedProduct.description || `View details and order on FindMyBites.`}`
        ),
        keywords: `${matchedProduct.name}, ${vendor.name}, ${vendor.category} ${vendor.city}, FindMyBites Shop`,
        canonical: canonical2,
        ogImage: prodImage,
        ogImageAlt: `${matchedProduct.name} by ${vendor.name}`,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <a href="${SITE_ORIGIN}/shop">Shop</a> \u203A <a href="${catUrl}">${escapeHtml(vendor.category)}</a> \u203A <span>${escapeHtml(matchedProduct.name)}</span></nav>`,
        h1: `${matchedProduct.name} \u2014 ${displayPrice}`,
        introParagraph: matchedProduct.description || `${matchedProduct.name} by ${vendor.name} in ${placeLabel}.`,
        bodyHtml: `<section>
          <img src="${escapeHtml(prodImage)}" alt="${escapeHtml(matchedProduct.name)}" width="480" height="360" style="max-width:360px;height:auto;border-radius:12px;margin-bottom:16px;" />
          <p><strong>Price:</strong> ${escapeHtml(displayPrice)}</p>
          <p><strong>Sold by:</strong> <a href="${vendorUrl}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.category)} \xB7 ${escapeHtml(placeLabel)})</p>
          ${matchedProduct.serves ? `<p><strong>Details:</strong> ${escapeHtml(matchedProduct.serves)}</p>` : ""}
          <p><a href="${vendorUrl}">More from ${escapeHtml(vendor.name)}</a> \xB7 <a href="${catUrl}">Browse ${escapeHtml(vendor.category)} in Shop</a></p>
        </section>`,
        footerHtml: buildActiveFooterHtml(indexableAll2, contact2, vendor.marketplace === "party"),
        isParty: vendor.marketplace === "party",
        jsonLdList: [
          {
            "@context": "https://schema.org",
            "@type": vendor.marketplace === "party" ? "Service" : "Product",
            name: matchedProduct.name,
            description: matchedProduct.description || `${matchedProduct.name} by ${vendor.name} in ${placeLabel}`,
            image: prodImage,
            url: canonical2,
            ...vendor.marketplace === "party" ? { provider: { "@type": "LocalBusiness", name: vendor.name, url: vendorUrl } } : { brand: { "@type": "Brand", name: vendor.name } },
            offers: {
              "@type": "Offer",
              url: canonical2,
              price: localPrice,
              priceCurrency: curr.code,
              availability: "https://schema.org/InStock",
              seller: { "@type": "LocalBusiness", name: vendor.name, url: vendorUrl }
            }
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
              { "@type": "ListItem", position: 2, name: "Shop", item: `${SITE_ORIGIN}/shop` },
              { "@type": "ListItem", position: 3, name: vendor.category, item: catUrl },
              { "@type": "ListItem", position: 4, name: matchedProduct.name, item: canonical2 }
            ]
          }
        ]
      });
      res.status(200).send(html2);
      return;
    }
    const shownEntries = [];
    for (const v of allActive2) {
      for (const p of v.products) {
        const elig = getProductShopEligibility(v, p);
        if (elig.shownInShop) {
          shownEntries.push({ vendor: v, product: p, eligibility: elig });
        }
      }
    }
    if (segments.length === 3 && segments[1] === "category") {
      const catSlug = segments[2];
      const catMatches = shownEntries.filter(
        ({ vendor }) => slugifySegment(vendor.category) === catSlug || vendor.extraCategories.some((c) => slugifySegment(c) === catSlug)
      );
      const catLabel2 = catMatches[0]?.vendor.category && slugifySegment(catMatches[0].vendor.category) === catSlug ? catMatches[0].vendor.category : humanizeSlug(catSlug);
      const canonical2 = `${SITE_ORIGIN}/shop/category/${encodeURIComponent(catSlug)}`;
      const isEmptyCat = catMatches.length === 0;
      if (isEmptyCat) {
        res.setHeader("X-Robots-Tag", "noindex, follow");
      }
      const itemsHtml = isEmptyCat ? `<section><p>No items are currently listed under ${escapeHtml(catLabel2)} in the Shop.</p><p><a href="${SITE_ORIGIN}/shop">Browse all Shop items</a></p></section>` : `<section><h2>${escapeHtml(catLabel2)} (${catMatches.length} items)</h2><ul style="padding-left:18px;">${catMatches.slice(0, 60).map(({ vendor, product, eligibility }) => {
        const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
        const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
        const basePrice = `${curr.symbol}${localPrice.toLocaleString("en-IN")}`;
        const displayPrice = eligibility.isPerGuest ? formatPerGuestPriceLabel(basePrice, product) : basePrice;
        const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`;
        return `<li style="margin-bottom:10px;"><a href="${prodHref}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(product.name)}</a> \u2014 ${escapeHtml(displayPrice)} \xB7 by <a href="${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.area || vendor.city)})</li>`;
      }).join("")}</ul></section>`;
      const html2 = renderHtml({
        title: buildSafeTitle(`${catLabel2} \u2014 Shop Hyderabad`),
        description: buildSafeDescription(
          isEmptyCat ? `Browse ${catLabel2} on FindMyBites Shop in Hyderabad.` : `Shop ${catMatches.length} ${catLabel2.toLowerCase()} items with real photos and prices from local vendors in Hyderabad on FindMyBites.`
        ),
        keywords: `${catLabel2} Hyderabad, shop ${catLabel2.toLowerCase()}, FindMyBites Shop`,
        canonical: canonical2,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <a href="${SITE_ORIGIN}/shop">Shop</a> \u203A <span>${escapeHtml(catLabel2)}</span></nav>`,
        h1: `${catLabel2} in FindMyBites Shop`,
        introParagraph: isEmptyCat ? `Explore custom cakes, bakery treats, and celebration packages on FindMyBites Shop.` : `Browse ${catMatches.length} available ${catLabel2.toLowerCase()} items from verified local stores.`,
        bodyHtml: itemsHtml,
        footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
        robotsContent: isEmptyCat ? "noindex, follow" : void 0,
        jsonLdList: isEmptyCat ? [] : [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `${catLabel2} \u2014 FindMyBites Shop`,
            numberOfItems: catMatches.length,
            itemListElement: catMatches.slice(0, 30).map(({ vendor, product }, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`,
              name: product.name
            }))
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
              { "@type": "ListItem", position: 2, name: "Shop", item: `${SITE_ORIGIN}/shop` },
              { "@type": "ListItem", position: 3, name: catLabel2, item: canonical2 }
            ]
          }
        ]
      });
      res.status(200).send(html2);
      return;
    }
    if (segments.length === 1) {
      const storeCount = new Set(shownEntries.map((e) => e.vendor.slug)).size;
      const shopCats = /* @__PURE__ */ new Map();
      for (const { vendor } of shownEntries) {
        const s = slugifySegment(vendor.category);
        if (s) shopCats.set(s, vendor.category);
      }
      const isEmptyShop = shownEntries.length === 0;
      if (isEmptyShop) {
        res.setHeader("X-Robots-Tag", "noindex, follow");
      }
      const canonical2 = `${SITE_ORIGIN}/shop`;
      const catNavHtml = shopCats.size ? `<section><h2>Shop Categories</h2><p>${Array.from(shopCats.entries()).map(
        ([slug, label]) => `<a href="${SITE_ORIGIN}/shop/category/${encodeURIComponent(slug)}">${escapeHtml(label)}</a>`
      ).join(" \xB7 ")}</p></section>` : "";
      const productListHtml = shownEntries.length ? `<section><h2>Available Products &amp; Packages (${shownEntries.length} items from ${storeCount} stores)</h2><ul style="padding-left:18px;">${shownEntries.slice(0, 60).map(({ vendor, product, eligibility }) => {
        const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
        const localPrice = Math.round(eligibility.effectivePriceUsd * curr.rate);
        const basePrice = `${curr.symbol}${localPrice.toLocaleString("en-IN")}`;
        const displayPrice = eligibility.isPerGuest ? formatPerGuestPriceLabel(basePrice, product) : basePrice;
        const prodHref = `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`;
        return `<li style="margin-bottom:10px;"><a href="${prodHref}" style="font-weight:700;color:#d95b16;text-decoration:none;">${escapeHtml(product.name)}</a> \u2014 ${escapeHtml(displayPrice)} \xB7 by <a href="${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}">${escapeHtml(vendor.name)}</a> (${escapeHtml(vendor.area || vendor.city)})</li>`;
      }).join("")}</ul></section>` : `<section><p>Browse local Hyderabad bakers, caterers, and party vendors on FindMyBites.</p></section>`;
      const html2 = renderHtml({
        title: buildSafeTitle("Shop Custom Cakes, Bakes & Party Packages"),
        description: buildSafeDescription(
          `Browse ${shownEntries.length} products and packages from ${storeCount} local Hyderabad stores with real photos and INR prices on FindMyBites Shop.`
        ),
        keywords: "shop custom cakes Hyderabad, brownies Hyderabad, balloon decor packages Hyderabad, FindMyBites Shop",
        canonical: canonical2,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>Shop</span></nav>`,
        h1: "FindMyBites Shop \u2014 Cakes, Bakes & Celebration Packages",
        introParagraph: `Explore ${shownEntries.length} products and packages from ${storeCount} local stores in Hyderabad with real photos and transparent INR pricing.`,
        bodyHtml: `${catNavHtml}${productListHtml}`,
        footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
        robotsContent: isEmptyShop ? "noindex, follow" : void 0,
        jsonLdList: isEmptyShop ? [] : [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: "FindMyBites Shop",
            numberOfItems: shownEntries.length,
            itemListElement: shownEntries.slice(0, 30).map(({ vendor, product }, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              url: `${SITE_ORIGIN}/shop/p/${encodeURIComponent(vendor.slug)}/${encodeURIComponent(buildShopProductSlug(product))}`,
              name: product.name
            }))
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
              { "@type": "ListItem", position: 2, name: "Shop", item: canonical2 }
            ]
          }
        ]
      });
      res.status(200).send(html2);
      return;
    }
  }
  const isAtHandle = segments.length === 1 && segments[0].startsWith("@") && segments[0].length > 1;
  if (isAtHandle || segments.length === 2 && (segments[0] === "v" || segments[0] === "fmb")) {
    const rawKey = isAtHandle ? segments[0].slice(1) : segments[1];
    const key = rawKey.replace(/[^a-z0-9-]/g, "");
    const isBioMode = isAtHandle || segments[0] === "fmb";
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexableAll2 = allActive2.filter(isIndexableVendor);
    if (isDemoVendorKey(key)) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      const demoHtml = renderHtml({
        title: buildSafeTitle("Storefront Unavailable"),
        description: buildSafeDescription(
          "This sample storefront preview is not publicly indexed. Browse active local home bakers, caterers, and event vendors in Hyderabad on FindMyBites."
        ),
        keywords: "FindMyBites, Hyderabad home bakers",
        canonical: `${SITE_ORIGIN}/`,
        ogImage: DEFAULT_OG_IMAGE,
        breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a></nav>`,
        h1: "Sample Storefront Preview",
        introParagraph: "This page is an internal demo preview and is not listed for public customers.",
        bodyHtml: `<p><a href="${SITE_ORIGIN}/">Browse active Hyderabad vendors on FindMyBites</a></p>`,
        footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
        jsonLdList: [],
        noIndex: true
      });
      res.status(200).send(demoHtml);
      return;
    }
    const fieldPath = isBioMode ? "bioHandle" : "slug";
    let vendor = allActive2.find((v) => fieldPath === "bioHandle" ? v.bioHandle.toLowerCase() === key : v.slug.toLowerCase() === key) || (isBioMode ? allActive2.find((v) => v.slug.toLowerCase() === key) : void 0) || allActive2.find(
      (v) => v.bioHandle.toLowerCase() === key || v.slug.toLowerCase() === key || v.slug.toLowerCase().startsWith(`${key}-`) || slugifySegment(v.name) === key
    );
    if (!vendor && key) {
      const direct = await queryActiveVendors({ fieldPath, value: key });
      vendor = direct[0];
    }
    if (vendor) {
      const isThinStorefront = !isIndexableVendor(vendor);
      if (vendor.isDemo) {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
      } else if (isThinStorefront) {
        res.setHeader("X-Robots-Tag", "noindex, follow");
      }
      const canonical2 = `${SITE_ORIGIN}/v/${encodeURIComponent(vendor.slug)}`;
      const ogImage = safePublicImage(vendor.image);
      const curr = COUNTRY_CURRENCY[vendor.country] || COUNTRY_CURRENCY.India;
      const isoCountry = COUNTRY_ISO[vendor.country] || "IN";
      const citySlug2 = slugifySegment(vendor.city);
      const areaSlug = slugifySegment(vendor.area);
      const catSlug = slugifySegment(vendor.category);
      const hasDistinctLocality = Boolean(areaSlug) && areaSlug !== citySlug2 && !STATE_NAME_SLUGS2.has(areaSlug);
      const localityCatSlug = isVendorBaker(vendor) ? "custom-cakes" : catSlug;
      const localityHref = `${SITE_ORIGIN}/${encodeURIComponent(citySlug2)}/${encodeURIComponent(areaSlug)}/${encodeURIComponent(localityCatSlug)}`;
      const isParty = vendor.marketplace === "party" || isPartyCategorySlug(catSlug);
      const isBaker = !isParty && isBakeryCategoryName(vendor.category);
      const brandLabel = isParty ? "PimpMyParty" : "FindMyBites";
      const placeLabel = hasDistinctLocality ? `${vendor.area}, ${vendor.city}` : vendor.city;
      const title2 = vendor.seoTitle ? trimAtWordBoundary(vendor.seoTitle, 60) : buildSafeTitle(`${vendor.name} \u2013 ${vendor.category} in ${placeLabel}`, brandLabel);
      const description2 = buildSafeDescription(
        vendor.seoDescription || `${vendor.tagline || vendor.description || `${vendor.name} in ${placeLabel}.`} ${isParty ? "View packages & book" : "View menu & order"} on ${brandLabel}.`
      );
      const keywords2 = vendor.seoKeywords || `${vendor.name}, ${vendor.category} in ${vendor.city}, ${vendor.area} ${vendor.category.toLowerCase()}, ${brandLabel}`;
      const schemaType = isBaker ? "Bakery" : !isParty && vendor.marketplace === "food" ? "FoodEstablishment" : "LocalBusiness";
      const breadcrumbsHtml2 = `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;">
        <a href="${SITE_ORIGIN}/">Home</a> \u203A
        <a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug2)}">${escapeHtml(vendor.city)}</a> \u203A
        ${hasDistinctLocality ? `<a href="${localityHref}">${escapeHtml(vendor.area)}</a> \u203A ` : ""}<a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug2)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)}</a> \u203A
        <span>${escapeHtml(vendor.name)}</span>
      </nav>`;
      const breadcrumbListItems = [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: vendor.city, item: `${SITE_ORIGIN}/city/${citySlug2}` }
      ];
      let nextPos = 3;
      if (hasDistinctLocality) {
        breadcrumbListItems.push({
          "@type": "ListItem",
          position: nextPos++,
          name: vendor.area,
          item: localityHref
        });
      }
      breadcrumbListItems.push(
        {
          "@type": "ListItem",
          position: nextPos++,
          name: vendor.category,
          item: `${SITE_ORIGIN}/${citySlug2}/${catSlug}`
        },
        { "@type": "ListItem", position: nextPos, name: vendor.name, item: canonical2 }
      );
      const catalogHeading = isParty ? "Event Packages &amp; Services" : isBaker ? "Signature Cakes, Menu &amp; Packages" : "Menu, Platters &amp; Catering Packages";
      const productListHtml = vendor.products.length ? `<section><h2>${catalogHeading}</h2><div style="display:grid;gap:14px;">${vendor.products.slice(0, 20).map((p) => {
        const localPrice = p.priceUsd > 0 ? Math.round(p.priceUsd * curr.rate) : 0;
        const priceSuffix = localPrice > 0 ? ` \u2014 ${escapeHtml(curr.symbol)}${localPrice.toLocaleString("en-IN")}` : "";
        const altText = `${p.name} by ${vendor.name} - ${vendor.category} in ${placeLabel}`;
        const imgHtml = p.image ? `<img src="${escapeHtml(safePublicImage(p.image))}" alt="${escapeHtml(altText)}" width="400" height="300" loading="lazy" style="max-width:200px;height:auto;border-radius:8px;" />` : "";
        return `<article style="border:1px solid #e5e7eb;padding:12px;border-radius:10px;">${imgHtml}<h3>${escapeHtml(p.name)}${priceSuffix}</h3>${p.description ? `<p>${escapeHtml(p.description)}</p>` : ""}</article>`;
      }).join("")}</div></section>` : "";
      const relatedVendors = indexableAll2.filter((other) => {
        if (other.slug === vendor.slug) return false;
        if (slugifySegment(other.city) !== citySlug2) return false;
        const sameLocality = hasDistinctLocality && vendorMatchesLocality(other, areaSlug);
        const sameCategory = slugifySegment(other.category) === catSlug || isBaker && isVendorBaker(other);
        return sameLocality || sameCategory;
      }).slice(0, 6);
      const localityLinkHtml = hasDistinctLocality ? `<p>Explore more <a href="${localityHref}">${escapeHtml(
        isBaker ? "Custom Cakes" : vendor.category
      )} in ${escapeHtml(vendor.area)}, ${escapeHtml(vendor.city)}</a> or browse all <a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug2)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)} in ${escapeHtml(vendor.city)}</a>.</p>` : `<p>Browse more <a href="${SITE_ORIGIN}/${encodeURIComponent(citySlug2)}/${encodeURIComponent(catSlug)}">${escapeHtml(vendor.category)} in ${escapeHtml(vendor.city)}</a>.</p>`;
      const relatedHtml = relatedVendors.length ? `<section style="margin-top:24px;"><h2>More Local Vendors in ${escapeHtml(vendor.city)}</h2><ul style="padding-left:18px;">${relatedVendors.map(renderVendorListItemHtml).join("")}</ul></section>` : "";
      const offerCatalogEntries = vendor.products.slice(0, 12).filter((p) => p.priceUsd > 0).map((p) => {
        const localPrice = Math.round(p.priceUsd * curr.rate);
        return {
          "@type": "Offer",
          url: canonical2,
          price: localPrice,
          priceCurrency: curr.code,
          availability: p.inStock === false ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
          itemOffered: {
            "@type": isParty ? "Service" : "Product",
            name: p.name,
            description: p.description || `${p.name} by ${vendor.name} in ${placeLabel}`,
            image: safePublicImage(p.image || vendor.image),
            ...isParty ? { provider: { "@type": "LocalBusiness", name: vendor.name } } : { brand: { "@type": "Brand", name: vendor.name } }
          }
        };
      });
      const businessJsonLd = {
        "@context": "https://schema.org",
        "@type": schemaType,
        "@id": `${canonical2}#business`,
        name: vendor.name,
        description: vendor.description || vendor.tagline || `${vendor.name} in ${placeLabel}`,
        url: canonical2,
        image: ogImage,
        ...vendor.whatsappNumber ? { telephone: `+${vendor.whatsappNumber}` } : {},
        priceRange: formatPriceRangeForCountry(vendor.priceTier, vendor.country),
        ...vendor.googleMapsUrl || vendor.instagramUrl ? { sameAs: [vendor.googleMapsUrl, vendor.instagramUrl].filter(Boolean) } : {},
        geo: {
          "@type": "GeoCoordinates",
          latitude: vendor.lat,
          longitude: vendor.lng
        },
        address: {
          "@type": "PostalAddress",
          streetAddress: vendor.area,
          addressLocality: vendor.city,
          addressRegion: vendor.state,
          addressCountry: isoCountry
        },
        ...vendor.reviewCount > 0 && vendor.rating > 0 ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: vendor.rating,
            reviewCount: vendor.reviewCount
          }
        } : {},
        ...offerCatalogEntries.length > 0 ? {
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: isParty ? `${vendor.name} Event Packages & Services` : isBaker ? `${vendor.name} Signature Cakes & Menu` : `${vendor.name} Menu & Catering Packages`,
            itemListElement: offerCatalogEntries
          }
        } : {}
      };
      if (!isParty) {
        businessJsonLd.servesCuisine = buildServesCuisine(vendor);
      }
      const html2 = renderHtml({
        title: title2,
        description: description2,
        keywords: keywords2,
        canonical: canonical2,
        ogImage,
        ogImageAlt: `${vendor.name} \u2013 ${vendor.category} in ${placeLabel}`,
        breadcrumbsHtml: breadcrumbsHtml2,
        h1: `${vendor.name} \xB7 ${vendor.category} in ${placeLabel}`,
        introParagraph: vendor.description || vendor.tagline || description2,
        bodyHtml: `${productListHtml}${localityLinkHtml}<p><a href="${escapeHtml(canonical2)}">${isParty ? "View packages and enquire on PimpMyParty" : "View menu and order on FindMyBites"}</a></p>${relatedHtml}`,
        footerHtml: buildActiveFooterHtml(indexableAll2, contact2, isParty),
        isParty,
        noIndex: Boolean(vendor.isDemo),
        robotsContent: vendor.isDemo ? "noindex, nofollow" : isThinStorefront ? "noindex, follow" : void 0,
        jsonLdList: vendor.isDemo || isThinStorefront ? [] : [
          businessJsonLd,
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: breadcrumbListItems
          }
        ]
      });
      res.status(200).send(html2);
      return;
    }
  }
  if (segments.length === 1 || segments.length > 3) {
    const [allActive2, contact2] = await Promise.all([
      queryActiveVendors(),
      fetchSiteContactAndPayment()
    ]);
    const indexableAll2 = allActive2.filter(isIndexableVendor);
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const notFoundHtml = renderHtml({
      title: buildSafeTitle("Page Not Found (404)"),
      description: buildSafeDescription(
        "The page you requested could not be found on FindMyBites Hyderabad."
      ),
      keywords: "FindMyBites Hyderabad",
      canonical: `${SITE_ORIGIN}/`,
      ogImage: DEFAULT_OG_IMAGE,
      breadcrumbsHtml: `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;"><a href="${SITE_ORIGIN}/">Home</a> \u203A <span>404 Not Found</span></nav>`,
      h1: "Page Not Found",
      introParagraph: "The URL you requested does not exist on FindMyBites.",
      bodyHtml: `<p><a href="${SITE_ORIGIN}/">Return to FindMyBites Hyderabad homepage</a> or explore <a href="${SITE_ORIGIN}/city/hyderabad">Hyderabad vendors</a>.</p>`,
      footerHtml: buildActiveFooterHtml(indexableAll2, contact2),
      jsonLdList: [],
      noIndex: true
    });
    res.status(404).send(notFoundHtml);
    return;
  }
  let citySlug = "";
  let localitySlug = "";
  let rawCatSlug = "";
  if (segments.length === 3) {
    citySlug = segments[0];
    localitySlug = segments[1];
    rawCatSlug = segments[2];
  } else if (segments.length === 2 && segments[0] === "city") {
    citySlug = segments[1];
  } else if (segments.length === 2 && segments[0] === "category") {
    rawCatSlug = segments[1];
  } else if (segments.length === 2) {
    citySlug = segments[0];
    rawCatSlug = segments[1];
  }
  const canonicalCatSlug = rawCatSlug ? CANONICAL_CATEGORY_ALIAS[rawCatSlug] || rawCatSlug : "";
  const isDuplicateCategoryAlias = Boolean(rawCatSlug && canonicalCatSlug !== rawCatSlug);
  const isStateAsLocality = Boolean(localitySlug && STATE_NAME_SLUGS2.has(localitySlug));
  const isPartyCategory = isPartyCategorySlug(canonicalCatSlug);
  const isNonBakerFood = !isPartyCategory && NON_BAKER_FOOD_SLUGS.has(canonicalCatSlug);
  const isChristmas = canonicalCatSlug === "christmas-cakes";
  const cityName = citySlug ? humanizeSlug(citySlug) : "";
  const localityName = localitySlug ? humanizeSlug(localitySlug) : "";
  const catLabel = isChristmas ? "Christmas Cakes & Plum Cakes" : canonicalCatSlug ? humanizeSlug(canonicalCatSlug) : "Home Bakers, Caterers & Party Vendors";
  const placeHeading = localityName && cityName ? `${localityName}, ${cityName}` : cityName || "Hyderabad & India";
  const [allActive, contact] = await Promise.all([
    queryActiveVendors(),
    fetchSiteContactAndPayment()
  ]);
  const indexableAll = allActive.filter(isIndexableVendor);
  const cityAndCatMatching = indexableAll.filter((v) => {
    const vCitySlug = slugifySegment(v.city);
    const cityOk = !citySlug || vCitySlug === citySlug || citySlug === "secunderabad" && vCitySlug === "hyderabad" || v.city.toLowerCase().includes(cityName.toLowerCase());
    if (!cityOk) return false;
    return vendorMatchesCategorySlug(v, canonicalCatSlug);
  });
  const strictMatching = localitySlug ? isStateAsLocality ? [] : cityAndCatMatching.filter((v) => vendorMatchesLocality(v, localitySlug)) : cityAndCatMatching;
  const isNoIndexDirectory = strictMatching.length === 0 || isStateAsLocality;
  if (isNoIndexDirectory) {
    res.setHeader("X-Robots-Tag", "noindex, follow");
  }
  const canonicalPath = citySlug && localitySlug && canonicalCatSlug ? `/${citySlug}/${localitySlug}/${canonicalCatSlug}` : citySlug && canonicalCatSlug ? `/${citySlug}/${canonicalCatSlug}` : citySlug ? `/city/${citySlug}` : canonicalCatSlug ? `/category/${canonicalCatSlug}` : "/";
  const canonical = `${SITE_ORIGIN}${canonicalPath}`;
  const pricedVendors = strictMatching.map((v) => v.startingPriceUsd).filter((n) => Number.isFinite(n) && n > 0);
  const minPriceInr = pricedVendors.length > 0 ? Math.round(Math.min(...pricedVendors) * 84) : null;
  const pricePhrase = minPriceInr ? ` Menus start from \u20B9${minPriceInr.toLocaleString("en-IN")}.` : "";
  const h1 = cityName ? `${catLabel} in ${placeHeading}` : `${catLabel} on FindMyBites`;
  const brandSuffix = isPartyCategory ? "PimpMyParty" : "FindMyBites";
  const title = buildSafeTitle(
    cityName ? `${catLabel} in ${placeHeading}` : `${catLabel}`,
    brandSuffix
  );
  const introParagraph = isNoIndexDirectory ? `No active ${catLabel.toLowerCase()} are listed in ${placeHeading} yet. Be the first local vendor here and launch a free storefront and free QR poster on FindMyBites. ${contact.commissionPolicyText}` : isPartyCategory ? `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} View packages and enquire on PimpMyParty by FindMyBites.` : isNonBakerFood ? `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} Compare menus and order on FindMyBites.` : `Browse local ${catLabel.toLowerCase()} in ${placeHeading}.${pricePhrase} View menus and order on FindMyBites.`;
  const description = buildSafeDescription(introParagraph);
  const keywords = `${catLabel.toLowerCase()} ${placeHeading.toLowerCase()}, ${brandSuffix}`;
  const breadcrumbsHtml = `<nav aria-label="Breadcrumb" style="font-size:13px;color:#555;margin-bottom:12px;">
    <a href="${SITE_ORIGIN}/">Home</a>
    ${cityName ? ` \u203A <a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">${escapeHtml(cityName)}</a>` : ""}
    ${localityName && cityName ? ` \u203A <span>${escapeHtml(localityName)}</span>` : ""}
    ${canonicalCatSlug ? ` \u203A <span>${escapeHtml(catLabel)}</span>` : ""}
  </nav>`;
  const listHtml = isNoIndexDirectory ? `<section>
        <h2>Be the first, list free</h2>
        <p>Are you a local baker, caterer, or decorator serving ${escapeHtml(placeHeading)}? <a href="${SITE_ORIGIN}/for-bakers">List your store free on FindMyBites</a> with a free storefront and free QR poster. ${escapeHtml(contact.commissionPolicyText)}</p>
        ${cityName && citySlug ? `<p><a href="${SITE_ORIGIN}/city/${encodeURIComponent(citySlug)}">Browse all active listings in ${escapeHtml(cityName)}</a></p>` : ""}
      </section>` : `<section><h2>${escapeHtml(catLabel)} in ${escapeHtml(placeHeading)}</h2><ul style="padding-left:18px;">${strictMatching.slice(0, 30).map(renderVendorListItemHtml).join("")}</ul></section>`;
  const faqs = isNoIndexDirectory ? [] : [
    {
      question: `How do I order ${catLabel.toLowerCase()} in ${placeHeading}?`,
      answer: `Open any listed storefront in ${placeHeading} on FindMyBites, review their real menu and photos, and place your enquiry or order. ${contact.commissionPolicyText}`
    },
    ...minPriceInr ? [
      {
        question: `What is the starting price for ${catLabel.toLowerCase()} in ${placeHeading}?`,
        answer: `Currently listed ${catLabel.toLowerCase()} in ${placeHeading} start from \u20B9${minPriceInr.toLocaleString("en-IN")}. Confirm custom designs and delivery timing on the vendor storefront.`
      }
    ] : [],
    {
      question: `Can I list my business under ${catLabel} in ${placeHeading}?`,
      answer: `Yes. Local vendors in ${placeHeading} can create a free storefront with up to 10 products and a free QR poster on FindMyBites. ${contact.commissionPolicyText}`
    }
  ];
  const faqHtml = faqs.length ? `<section style="margin-top:24px;"><h2>Frequently Asked Questions</h2>${faqs.map(
    (f) => `<h3 style="margin-bottom:4px;">${escapeHtml(f.question)}</h3><p style="margin-top:0;">${escapeHtml(f.answer)}</p>`
  ).join("")}</section>` : "";
  const breadcrumbItems = [
    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` }
  ];
  let pos = 2;
  if (cityName) {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: pos++,
      name: cityName,
      item: `${SITE_ORIGIN}/city/${citySlug}`
    });
  }
  if (localityName && cityName) {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: pos++,
      name: localityName,
      item: canonical
    });
  }
  if (canonicalCatSlug) {
    breadcrumbItems.push({
      "@type": "ListItem",
      position: pos,
      name: catLabel,
      item: canonical
    });
  }
  const jsonLdList = isNoIndexDirectory ? [] : [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: h1,
      numberOfItems: strictMatching.length,
      itemListElement: strictMatching.slice(0, 30).map((v, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${SITE_ORIGIN}/v/${v.slug}`,
        name: v.name
      }))
    },
    ...faqs.length > 0 && !isDuplicateCategoryAlias ? [
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer }
        }))
      }
    ] : [],
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbItems
    }
  ];
  const html = renderHtml({
    title,
    description,
    keywords,
    canonical,
    ogImage: DEFAULT_OG_IMAGE,
    breadcrumbsHtml,
    h1,
    introParagraph,
    bodyHtml: `${listHtml}${faqHtml}`,
    footerHtml: buildActiveFooterHtml(indexableAll, contact, isPartyCategory),
    isParty: isPartyCategory,
    robotsContent: isNoIndexDirectory ? "noindex, follow" : void 0,
    jsonLdList
  });
  res.status(200).send(html);
}

// api/cron/purge-leads.ts
import { createClient as createClient2 } from "@supabase/supabase-js";
function sendJson(res, status, payload) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}
async function handler2(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const supabase = supabaseUrl && supabaseKey ? createClient2(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  }) : null;
  const clientIp = extractClientIp(req.headers, req.socket?.remoteAddress || void 0);
  const rateCheck = await checkServerlessRateLimit(
    supabase,
    hashRateLimitKey("lead-retention-cron-vercel", clientIp),
    3600,
    12
  );
  if (!rateCheck.allowed) {
    return sendJson(res, 429, { error: "Too many purge attempts. Try again later." });
  }
  const authCheck = verifyCronSecretHeader(req.headers || {});
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { error: authCheck.error });
  }
  if (!supabase) {
    return sendJson(res, 503, { error: "Database credentials are not configured on the server." });
  }
  try {
    const result = await runLeadRetentionPurge(supabase, {
      uid: "cron",
      email: "cron@system",
      source: "cron"
    });
    return sendJson(res, 200, result);
  } catch (err) {
    console.error("[Cron /api/cron/purge-leads error]:", err);
    return sendJson(res, 500, {
      error: "Scheduled retention purge failed."
    });
  }
}

// src/data/vendors.ts
var STATES_BY_COUNTRY = {
  India: [
    { name: "Telangana", cities: ["Hyderabad", "Secunderabad", "Warangal", "Nizamabad"], lat: 17.385, lng: 78.4867 },
    { name: "Maharashtra", cities: ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane"], lat: 19.076, lng: 72.8777 },
    { name: "Karnataka", cities: ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi"], lat: 12.9716, lng: 77.5946 },
    { name: "Delhi NCR", cities: ["Delhi NCR", "New Delhi", "Gurugram", "Noida", "Ghaziabad", "Faridabad"], lat: 28.6139, lng: 77.209 },
    { name: "Kerala", cities: ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur"], lat: 9.9312, lng: 76.2673 },
    { name: "Tamil Nadu", cities: ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli"], lat: 13.0827, lng: 80.2707 },
    { name: "Gujarat", cities: ["Ahmedabad", "Surat", "Vadodara", "Rajkot"], lat: 23.0225, lng: 72.5714 },
    { name: "West Bengal", cities: ["Kolkata", "Siliguri", "Howrah", "Durgapur"], lat: 22.5726, lng: 88.3639 },
    { name: "Rajasthan", cities: ["Jaipur", "Udaipur", "Jodhpur", "Kota"], lat: 26.9124, lng: 75.7873 },
    { name: "Punjab & Chandigarh", cities: ["Chandigarh", "Ludhiana", "Amritsar", "Jalandhar"], lat: 30.7333, lng: 76.7794 },
    { name: "Uttar Pradesh", cities: ["Lucknow", "Agra", "Kanpur", "Varanasi", "Prayagraj"], lat: 26.8467, lng: 80.9462 },
    { name: "Goa", cities: ["Panaji", "North Goa", "South Goa", "Margao"], lat: 15.2993, lng: 74.124 },
    { name: "Andhra Pradesh", cities: ["Visakhapatnam", "Vijayawada", "Tirupati", "Guntur"], lat: 17.6868, lng: 83.2185 },
    { name: "Madhya Pradesh", cities: ["Indore", "Bhopal", "Gwalior", "Jabalpur"], lat: 22.7196, lng: 75.8577 },
    { name: "Haryana", cities: ["Gurugram", "Faridabad", "Panipat", "Ambala", "Karnal"], lat: 29.0588, lng: 76.0856 },
    { name: "Bihar", cities: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur"], lat: 25.5941, lng: 85.1376 },
    { name: "Odisha", cities: ["Bhubaneswar", "Cuttack", "Puri", "Rourkela"], lat: 20.2961, lng: 85.8245 },
    { name: "Assam", cities: ["Guwahati", "Silchar", "Dibrugarh", "Jorhat"], lat: 26.1445, lng: 91.7362 },
    { name: "Jharkhand", cities: ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro"], lat: 23.3441, lng: 85.3096 },
    { name: "Chhattisgarh", cities: ["Raipur", "Bilaspur", "Bhilai", "Durg"], lat: 21.2514, lng: 81.6296 },
    { name: "Uttarakhand", cities: ["Dehradun", "Haridwar", "Rishikesh", "Nainital"], lat: 30.3165, lng: 78.0322 },
    { name: "Himachal Pradesh", cities: ["Shimla", "Manali", "Dharamshala", "Solan"], lat: 31.1048, lng: 77.1734 },
    { name: "Jammu & Kashmir", cities: ["Srinagar", "Jammu", "Leh"], lat: 34.0837, lng: 74.7973 },
    { name: "Puducherry", cities: ["Puducherry", "Karaikal"], lat: 11.9416, lng: 79.8083 },
    { name: "Tripura", cities: ["Agartala"], lat: 23.8315, lng: 91.2868 },
    { name: "Meghalaya", cities: ["Shillong"], lat: 25.5788, lng: 91.8933 },
    { name: "Manipur", cities: ["Imphal"], lat: 24.817, lng: 93.9368 },
    { name: "Nagaland", cities: ["Kohima", "Dimapur"], lat: 25.6751, lng: 94.1086 },
    { name: "Mizoram", cities: ["Aizawl"], lat: 23.7271, lng: 92.7176 },
    { name: "Arunachal Pradesh", cities: ["Itanagar"], lat: 27.0844, lng: 93.6053 },
    { name: "Sikkim", cities: ["Gangtok"], lat: 27.3389, lng: 88.6065 },
    { name: "Andaman & Nicobar Islands", cities: ["Port Blair"], lat: 11.6234, lng: 92.7265 }
  ],
  "Dubai / UAE": [
    { name: "Dubai", cities: ["Dubai", "Downtown Dubai", "Dubai Marina", "Palm Jumeirah"], lat: 25.2048, lng: 55.2708 },
    { name: "Abu Dhabi", cities: ["Abu Dhabi", "Al Ain"], lat: 24.4539, lng: 54.3773 },
    { name: "Sharjah", cities: ["Sharjah"], lat: 25.3463, lng: 55.4209 },
    { name: "Ajman", cities: ["Ajman"], lat: 25.4052, lng: 55.5136 },
    { name: "Ras Al Khaimah", cities: ["Ras Al Khaimah"], lat: 25.7895, lng: 55.9432 },
    { name: "Fujairah", cities: ["Fujairah"], lat: 25.1288, lng: 56.3265 }
  ],
  "Sri Lanka": [
    { name: "Western Province", cities: ["Colombo", "Dehiwala", "Mount Lavinia", "Negombo"], lat: 6.9271, lng: 79.8612 },
    { name: "Central Province", cities: ["Kandy", "Nuwara Eliya"], lat: 7.2906, lng: 80.6337 },
    { name: "Southern Province", cities: ["Galle", "Matara", "Bentota"], lat: 6.0535, lng: 80.221 },
    { name: "North Western Province", cities: ["Kurunegala"], lat: 7.4818, lng: 80.3609 },
    { name: "Northern Province", cities: ["Jaffna"], lat: 9.6615, lng: 80.0255 }
  ],
  Pakistan: [
    { name: "Punjab", cities: ["Lahore", "Rawalpindi", "Faisalabad", "Multan"], lat: 31.5204, lng: 74.3587 },
    { name: "Sindh", cities: ["Karachi", "Hyderabad"], lat: 24.8607, lng: 67.0011 },
    { name: "Islamabad Capital Territory", cities: ["Islamabad"], lat: 33.6844, lng: 73.0479 },
    { name: "Khyber Pakhtunkhwa", cities: ["Peshawar", "Abbottabad"], lat: 34.0151, lng: 71.5249 },
    { name: "Balochistan", cities: ["Quetta"], lat: 30.1798, lng: 66.975 }
  ],
  Bangladesh: [
    { name: "Dhaka Division", cities: ["Dhaka", "Gazipur", "Narayanganj"], lat: 23.8103, lng: 90.4125 },
    { name: "Chattogram Division", cities: ["Chattogram", "Cox's Bazar"], lat: 22.3569, lng: 91.7832 },
    { name: "Sylhet Division", cities: ["Sylhet"], lat: 24.8949, lng: 91.8687 },
    { name: "Rajshahi Division", cities: ["Rajshahi"], lat: 24.3745, lng: 88.6042 },
    { name: "Khulna Division", cities: ["Khulna"], lat: 22.8456, lng: 89.5403 }
  ],
  Nepal: [
    { name: "Bagmati Province", cities: ["Kathmandu", "Lalitpur / Patan", "Bhaktapur"], lat: 27.7172, lng: 85.324 },
    { name: "Gandaki Province", cities: ["Pokhara"], lat: 28.2096, lng: 83.9856 },
    { name: "Lumbini Province", cities: ["Butwal", "Bhairahawa"], lat: 27.7006, lng: 83.4483 },
    { name: "Koshi Province", cities: ["Biratnagar", "Dharan"], lat: 26.4525, lng: 87.2718 },
    { name: "Madhesh Province", cities: ["Janakpur", "Birgunj"], lat: 26.7271, lng: 85.9407 }
  ]
};
var DEFAULT_COMMISSION_POLICY_TEXT3 = "No monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.";
var FOOD_CATEGORIES = [
  "Bakers & Cakes",
  "Home Bakers & Cloud Kitchens",
  "Live Counters & Food Stalls",
  "Catering Services",
  "Private Chefs & Home Dining",
  "Bar, Mocktails & Beverage Carts",
  "Snack Boxes & Party Platters",
  "Dessert Tables & Sweet Stations",
  "Gifting, Hampers & Return Favors",
  "Mithai, Chocolatiers & Dates",
  "Food Trucks & Pop-Up Carts",
  "Healthy, Vegan & Diet Catering"
];
var PARTY_CATEGORIES = [
  "Wedding & Party Decor",
  "Balloon & Theme Birthday Decor",
  "Event & Wedding Planners",
  "DJs, Sound & Live Bands",
  "Photographers & Videographers",
  "Venues, Farmhouses & Villas",
  "Photo Booths & 360 Spinners",
  "Kids Entertainment & Mascots",
  "Anchors, Emcees & Performers",
  "Makeup, Hair & Mehendi Artists",
  "Event Rentals, Furniture & Tents",
  "Lighting, AV & Cold Fireworks"
];
var ALL_CATEGORIES = [...FOOD_CATEGORIES, ...PARTY_CATEGORIES];

// src/utils/seoDirectory.ts
function slugifySeoSegment(raw) {
  return raw.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
var UPPERCASE_SEO_WORDS = /* @__PURE__ */ new Set(["ncr", "hsr", "jp", "btm", "dlf", "kphb", "omr", "hitec", "upi", "qr", "dj", "djs", "av"]);
function humanizeSeoSegment(slug) {
  return slug.split("-").filter(Boolean).map((w) => {
    const lower = w.toLowerCase();
    if (lower === "and") return "&";
    if (UPPERCASE_SEO_WORDS.has(lower)) return lower.toUpperCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ").replace(/\s+&\s+/g, " & ");
}
function trimSeoTextAtWordBoundary(raw, maxLen) {
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  const slice = normalized.slice(0, maxLen + 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(maxLen * 0.55) ? slice.slice(0, lastSpace) : normalized.slice(0, maxLen);
  return cut.replace(/[\s,|–\-·:;]+$/, "").trim();
}
function buildShortSeoTitle(primary, brand = "FindMyBites") {
  const suffix = ` | ${brand}`;
  const full = `${primary.trim()}${suffix}`;
  if (full.length <= 60) return full;
  const maxPrimary = 60 - suffix.length;
  if (maxPrimary >= 18) {
    return `${trimSeoTextAtWordBoundary(primary, maxPrimary)}${suffix}`;
  }
  return trimSeoTextAtWordBoundary(primary, 60);
}
var CANONICAL_CATEGORY_ALIAS2 = {
  "birthday-cakes": "custom-cakes",
  "custom-birthday-cakes": "custom-cakes",
  "cakes-near-me": "custom-cakes",
  "christmas-plum-cakes": "christmas-cakes",
  "plum-cakes": "christmas-cakes",
  "brownies-near-me": "brownies"
};
var RESERVED_TOP_LEVEL_SLUGS = /* @__PURE__ */ new Set([
  "v",
  "fmb",
  "claim",
  "api",
  "assets",
  "city",
  "category",
  "sitemap.xml",
  "robots.txt",
  "box-and-bite",
  "mystery-boxes",
  "for-bakers",
  "pricing-kit",
  "growth-tips",
  "contact",
  "terms",
  "privacy",
  "refund-policy",
  "shipping-policy"
]);
var POPULAR_LOCALITIES_BY_CITY = {
  hyderabad: [
    "Kukatpally",
    "KPHB",
    "Madhapur",
    "Gachibowli",
    "Kondapur",
    "Banjara Hills",
    "Jubilee Hills",
    "Miyapur",
    "Secunderabad"
  ],
  secunderabad: [
    "Bolarum",
    "Sainikpuri",
    "Yapral",
    "Trimulgherry",
    "Alwal",
    "Marredpally"
  ],
  bengaluru: [
    "Indiranagar",
    "Koramangala",
    "Whitefield",
    "HSR Layout",
    "Jayanagar",
    "JP Nagar"
  ],
  mumbai: [
    "Bandra",
    "Powai",
    "Andheri",
    "Juhu",
    "Lower Parel",
    "Thane West"
  ],
  "delhi-ncr": [
    "South Delhi",
    "Gurugram",
    "Noida",
    "Vasant Kunj",
    "Saket",
    "Dwarka"
  ],
  chennai: [
    "Anna Nagar",
    "Adyar",
    "Velachery",
    "T Nagar",
    "Besant Nagar",
    "OMR"
  ],
  pune: [
    "Koregaon Park",
    "Baner",
    "Kothrud",
    "Viman Nagar",
    "Wakad",
    "Kalyani Nagar"
  ],
  kolkata: [
    "Salt Lake",
    "Park Street",
    "Ballygunge",
    "New Town",
    "Alipore",
    "South Kolkata"
  ]
};
var SEO_CITIES = (() => {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const [country, regions] of Object.entries(STATES_BY_COUNTRY)) {
    for (const region of regions) {
      for (const city of region.cities) {
        const slug = slugifySeoSegment(city);
        if (!slug || seen.has(slug) || RESERVED_TOP_LEVEL_SLUGS.has(slug)) continue;
        seen.add(slug);
        out.push({
          slug,
          city,
          state: region.name,
          country,
          lat: region.lat,
          lng: region.lng
        });
      }
    }
  }
  return out;
})();
var SEO_CATEGORIES = [
  ...ALL_CATEGORIES.map((category) => {
    const isFood = FOOD_CATEGORIES.includes(category);
    return {
      slug: slugifySeoSegment(category),
      category,
      marketplace: isFood ? "food" : "party"
    };
  }),
  {
    slug: "cakes-near-me",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Custom Cakes & Home Bakers",
    shortLabel: "Custom Cakes"
  },
  {
    slug: "birthday-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Custom Cakes",
    shortLabel: "Custom Cakes",
    searchKeyword: "birthday"
  },
  {
    slug: "custom-birthday-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Custom Cakes",
    shortLabel: "Custom Cakes",
    searchKeyword: "birthday"
  },
  {
    slug: "eggless-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Eggless Cakes",
    shortLabel: "Eggless Cakes",
    quickTag: "Eggless"
  },
  {
    slug: "bento-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Bento Cakes",
    shortLabel: "Bento Cakes",
    searchKeyword: "bento"
  },
  {
    slug: "brownies",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Brownies & Dessert Boxes",
    shortLabel: "Brownies",
    searchKeyword: "brownie"
  },
  {
    slug: "brownies-near-me",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Brownies & Dessert Boxes",
    shortLabel: "Brownies",
    searchKeyword: "brownie"
  },
  {
    slug: "custom-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Custom Cakes",
    shortLabel: "Custom Cakes",
    searchKeyword: "custom"
  },
  {
    slug: "wedding-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Wedding Cakes",
    shortLabel: "Wedding Cakes",
    quickTag: "Wedding Ready",
    searchKeyword: "wedding"
  },
  {
    slug: "home-bakers",
    category: "Home Bakers & Cloud Kitchens",
    marketplace: "food",
    displayLabel: "Home Bakers",
    shortLabel: "Home Bakers"
  },
  {
    slug: "cupcakes-and-desserts",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Cupcakes & Desserts",
    shortLabel: "Cupcakes & Desserts",
    searchKeyword: "cupcake"
  },
  {
    slug: "christmas-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Christmas Plum Cakes",
    shortLabel: "Christmas Cakes",
    isChristmasHub: true
  },
  {
    slug: "christmas-plum-cakes",
    category: "Bakers & Cakes",
    marketplace: "food",
    displayLabel: "Christmas Plum Cakes",
    shortLabel: "Christmas Plum Cakes",
    isChristmasHub: true
  }
];
function findSeoCityBySlug(slug) {
  const target = slugifySeoSegment(slug);
  return SEO_CITIES.find((c) => c.slug === target) ?? null;
}
function findSeoCategoryBySlug(slug) {
  const target = slugifySeoSegment(slug);
  return SEO_CATEGORIES.find((c) => c.slug === target) ?? null;
}
var NON_BAKER_FOOD_SLUGS2 = /* @__PURE__ */ new Set([
  "catering-services",
  "live-counters-and-food-stalls",
  "bar-mocktails-and-beverage-carts",
  "snack-boxes-and-party-platters",
  "mithai-chocolatiers-and-dates",
  "gifting-hampers-and-return-favors"
]);
function buildLocalFaqs(cityName, localityName, categoryLabel, _startingPriceInr, isChristmasHub, marketplace = "food", categorySlug = "", commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT3) {
  const areaLabel = localityName ? `${localityName}${cityName ? `, ${cityName}` : ""}` : cityName || "Hyderabad";
  const cityLabel = cityName || "Hyderabad";
  const policy = commissionPolicyText.trim() || DEFAULT_COMMISSION_POLICY_TEXT3;
  if (marketplace === "party") {
    return [
      {
        question: `How do I book ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
        answer: `Browse local ${categoryLabel.toLowerCase()} listed in ${areaLabel} on PimpMyParty by FindMyBites, compare their packages and photos, and enquire on their storefront. ${policy}`
      },
      {
        question: `How do fees work for ${categoryLabel.toLowerCase()} on FindMyBites?`,
        answer: policy
      },
      {
        question: `How can a party vendor in ${areaLabel} get listed?`,
        answer: `Local decorators, planners, and event vendors in ${areaLabel} can create a free storefront with up to 10 packages and a free QR poster on FindMyBites. ${policy}`
      }
    ];
  }
  if (isChristmasHub) {
    return [
      {
        question: `How do I order Christmas cakes in ${areaLabel}?`,
        answer: `Browse local bakers in ${areaLabel} on FindMyBites, review their real cake menus and prices, and place your enquiry or order. ${policy}`
      },
      {
        question: `How do fees and commissions work on FindMyBites?`,
        answer: policy
      },
      {
        question: `Can home bakers list their Christmas plum cakes in ${areaLabel} for free?`,
        answer: `Yes. Home bakers in ${areaLabel} can publish a free storefront with up to 10 products and a free QR poster. ${policy}`
      }
    ];
  }
  if (NON_BAKER_FOOD_SLUGS2.has(categorySlug)) {
    return [
      {
        question: `How do I book ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
        answer: `Browse local ${categoryLabel.toLowerCase()} in ${areaLabel} on FindMyBites, compare listed menus, and enquire or order on their storefront. ${policy}`
      },
      {
        question: `How do fees work on catering or food box orders?`,
        answer: policy
      },
      {
        question: `Can caterers and snack box kitchens in ${areaLabel} list for free?`,
        answer: `Yes. Any caterer or kitchen in ${areaLabel} can create a free storefront page and free QR poster. ${policy}`
      }
    ];
  }
  return [
    {
      question: `How do I order ${categoryLabel.toLowerCase()} in ${areaLabel}?`,
      answer: `Browse local home bakers and kitchens in ${areaLabel} on FindMyBites, view their real product menus and photos, and enquire or order. ${policy}`
    },
    {
      question: `How do fees and commissions work on cake orders in ${cityLabel}?`,
      answer: policy
    },
    {
      question: `Can home bakers in ${areaLabel} list their bakery for free?`,
      answer: `Yes. Home bakers in ${areaLabel} can launch a free storefront page with a bio-link, free QR poster, and up to 10 products. ${policy}`
    }
  ];
}
function resolveSeoDirectoryRoute(pathname, commissionPolicyText = DEFAULT_COMMISSION_POLICY_TEXT3) {
  const trimmed = pathname.replace(/^\/+|\/+$/g, "");
  if (!trimmed) return null;
  const parts = trimmed.split("/").map((p) => {
    try {
      return decodeURIComponent(p).toLowerCase();
    } catch {
      return p.toLowerCase();
    }
  });
  if (parts[0] === "v" || parts[0] === "fmb" || parts[0] === "claim" || parts[0] === "api" || parts[0] === "assets" || parts[0].startsWith("@")) {
    return null;
  }
  let cityEntry = null;
  let localitySlug = null;
  let localityName = null;
  let categoryEntry = null;
  if (parts.length === 3) {
    cityEntry = findSeoCityBySlug(parts[0]);
    categoryEntry = findSeoCategoryBySlug(parts[2]);
    const cleanLocality = slugifySeoSegment(parts[1]);
    if (!cityEntry || !categoryEntry || !cleanLocality || RESERVED_TOP_LEVEL_SLUGS.has(cleanLocality)) {
      return null;
    }
    localitySlug = cleanLocality;
    const knownLocalities = POPULAR_LOCALITIES_BY_CITY[cityEntry.slug] || [];
    const matchedKnown = knownLocalities.find((loc) => slugifySeoSegment(loc) === cleanLocality);
    localityName = matchedKnown || humanizeSeoSegment(cleanLocality);
  } else if (parts.length === 2 && parts[0] === "city") {
    cityEntry = findSeoCityBySlug(parts[1]);
  } else if (parts.length === 2 && parts[0] === "category") {
    categoryEntry = findSeoCategoryBySlug(parts[1]);
  } else if (parts.length === 2) {
    cityEntry = findSeoCityBySlug(parts[0]);
    categoryEntry = findSeoCategoryBySlug(parts[1]);
    if (!cityEntry || !categoryEntry) return null;
  } else if (parts.length === 1) {
    cityEntry = findSeoCityBySlug(parts[0]);
    if (!cityEntry) {
      categoryEntry = findSeoCategoryBySlug(parts[0]);
    }
  } else {
    return null;
  }
  if (!cityEntry && !categoryEntry) return null;
  const subject = categoryEntry?.isChristmasHub ? "Christmas Cakes & Plum Cakes" : categoryEntry?.shortLabel || categoryEntry?.displayLabel || categoryEntry?.category || "Home Bakers, Caterers & Party Vendors";
  const canonicalCategorySlug = categoryEntry ? CANONICAL_CATEGORY_ALIAS2[categoryEntry.slug] || categoryEntry.slug : null;
  const canonicalPath = cityEntry && localitySlug && canonicalCategorySlug ? `/${cityEntry.slug}/${localitySlug}/${canonicalCategorySlug}` : cityEntry && canonicalCategorySlug ? `/${cityEntry.slug}/${canonicalCategorySlug}` : cityEntry ? `/city/${cityEntry.slug}` : `/category/${canonicalCategorySlug}`;
  const placeHeading = localityName && cityEntry ? `${localityName}, ${cityEntry.city}` : cityEntry ? cityEntry.city : "Hyderabad & India";
  const h1 = cityEntry ? `${subject} in ${placeHeading}` : `${subject} on FindMyBites`;
  const isParty = categoryEntry?.marketplace === "party";
  const isNonBakerFood = !isParty && Boolean(categoryEntry && NON_BAKER_FOOD_SLUGS2.has(categoryEntry.slug));
  const title = buildShortSeoTitle(
    cityEntry ? `${subject} in ${placeHeading}` : subject,
    isParty ? "PimpMyParty" : "FindMyBites"
  );
  const introParagraph = isParty ? cityEntry ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. View packages and enquire on PimpMyParty by FindMyBites.` : `Browse local ${subject.toLowerCase()} on PimpMyParty by FindMyBites. View packages and enquire easily.` : isNonBakerFood ? cityEntry ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. Compare listed menus and order on FindMyBites.` : `Browse local ${subject.toLowerCase()} on FindMyBites. Compare listed menus and order easily.` : cityEntry ? `Browse local ${subject.toLowerCase()} serving ${placeHeading}. View real menus and order on FindMyBites.` : `Browse local ${subject.toLowerCase()} on FindMyBites. View real menus and order easily.`;
  const description = trimSeoTextAtWordBoundary(introParagraph, 155);
  const keywords = `${subject.toLowerCase()} in ${placeHeading.toLowerCase()}, ${isParty ? "PimpMyParty" : "FindMyBites"}`;
  return {
    cityEntry,
    localitySlug,
    localityName,
    categoryEntry,
    canonicalPath,
    h1,
    title,
    description,
    introParagraph,
    keywords,
    faqs: buildLocalFaqs(
      cityEntry?.city ?? null,
      localityName,
      subject,
      void 0,
      categoryEntry?.isChristmasHub,
      isParty ? "party" : "food",
      canonicalCategorySlug || "",
      commissionPolicyText
    )
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var app = express();
app.use(
  express.json({
    limit: "12mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    }
  })
);
app.use("/api/db", createSupabaseApiRouter());
app.all("/api/cron/purge-leads", (req, res) => {
  void handler2(req, res);
});
var CRAWLER_UA_RE = /(googlebot|google-inspectiontool|bingbot|yandex|baiduspider|duckduckbot|slurp|facebookexternalhit|facebot|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|applebot|embedly|quora|outbrain|rogerbot)/i;
function resolveBaseUrl(req) {
  if (process.env.APP_URL && !process.env.APP_URL.includes("MY_APP_URL")) {
    return process.env.APP_URL.replace(/\/$/, "");
  }
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "www.findmybites.com";
  return `${proto}://${host}`;
}
var DEFAULT_LLMS_TXT = `# FindMyBites

> FindMyBites (operating with PimpMyParty and BOX & BITE) is a Hyderabad-first local marketplace connecting customers with independent home bakers, custom cake artists, party caterers, balloon and theme decorators, and corporate gifting kitchens. Bakers and vendors get free storefronts and free QR posters \u2014 no monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.

## Core Pages

- [FindMyBites Homepage](https://www.findmybites.com/): Discover Hyderabad home bakers, custom cakes, Christmas boxes, party catering, and decor vendors.
- [Hyderabad Vendors Directory](https://www.findmybites.com/city/hyderabad): Browse active local bakers, caterers, and event vendors across Hyderabad and Secunderabad.
- [Mystery Gift Boxes](https://www.findmybites.com/mystery-boxes): Curated surprise gift boxes with scheduled Hyderabad delivery.
- [BOX & BITE Corporate Gifting](https://www.findmybites.com/box-and-bite): Artisanal corporate hampers, meeting snack boxes, and custom-branded team gifting boxes.
- [For Bakers & Vendors](https://www.findmybites.com/for-bakers): Free one-page online storefront, QR menu poster, and WhatsApp ordering for home bakers, caterers, and party decorators.

## Company, Contact & Legal

- [About FindMyBites](https://www.findmybites.com/about): Platform overview and Hyderabad coverage.
- [Contact Us](https://www.findmybites.com/contact): Reach FindMyBites Hyderabad via hello@findmybites.com or +91 90526 81374.
- [Terms & Conditions](https://www.findmybites.com/terms): Platform and independent vendor terms.
- [Privacy Policy](https://www.findmybites.com/privacy): Customer and vendor data privacy policy.
- [Refund & Cancellation Policy](https://www.findmybites.com/refund-policy): Order cancellation and refund terms.
- [Shipping & Delivery Policy](https://www.findmybites.com/shipping-policy): Delivery slots and kitchen pickup policy.
`;
function loadLlmsMarkdown() {
  for (const candidate of [
    path.resolve(__dirname, "public", "llms.txt"),
    path.resolve(__dirname, "dist", "llms.txt")
  ]) {
    if (fs2.existsSync(candidate)) {
      try {
        return fs2.readFileSync(candidate, "utf8");
      } catch {
      }
    }
  }
  return DEFAULT_LLMS_TXT;
}
var KNOWN_SINGLE_SEGMENT_ROUTES = /* @__PURE__ */ new Set([
  "about",
  "about-us",
  "contact",
  "contact-us",
  "terms",
  "terms-and-conditions",
  "privacy",
  "privacy-policy",
  "refund",
  "refund-policy",
  "cancellation-policy",
  "shipping",
  "shipping-policy",
  "delivery-policy",
  "box-and-bite",
  "mystery-boxes",
  "for-bakers",
  "claim",
  "admin",
  "pricing",
  "explore",
  "christmas",
  "shop"
]);
function isKnownSpaRoute(pathname) {
  const clean = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/") return true;
  const segments = clean.split("/").filter(Boolean).map((s) => s.toLowerCase());
  if (segments.length === 0) return true;
  if (segments.length === 1) {
    return KNOWN_SINGLE_SEGMENT_ROUTES.has(segments[0]) || segments[0].startsWith("@");
  }
  if (segments.length === 2) {
    if (segments[0] === "v" || segments[0] === "fmb" || segments[0] === "city" || segments[0] === "category" || segments[0] === "box-and-bite") {
      return true;
    }
  }
  if (segments.length === 3 && segments[0] === "mystery-boxes" && segments[1] === "order") {
    return true;
  }
  if (segments.length === 3 && segments[0] === "shop" && segments[1] === "category") {
    return true;
  }
  if (segments.length === 4 && segments[0] === "shop" && segments[1] === "p") {
    return true;
  }
  try {
    return Boolean(resolveSeoDirectoryRoute(clean));
  } catch {
    return false;
  }
}
app.get("/robots.txt", (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.type("text/plain").send(
    [
      "User-agent: *",
      "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /claim",
      "Disallow: /mystery-boxes/order/",
      "",
      `Sitemap: ${baseUrl}/sitemap.xml`
    ].join("\n")
  );
});
app.get("/llms.txt", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.type("text/markdown; charset=utf-8").send(loadLlmsMarkdown());
});
app.get("/sitemap.xml", async (req, res) => {
  try {
    const baseUrl = resolveBaseUrl(req);
    const xml = await buildDynamicSitemapXml(baseUrl);
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.type("application/xml; charset=utf-8").send(xml);
  } catch (err) {
    console.error("Dynamic sitemap error:", err);
    res.status(500).type("text/plain").send("Failed to generate sitemap");
  }
});
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  const p = req.path || "/";
  if (p === "/" || p === "") {
    res.setHeader(
      "Link",
      '</llms.txt>; rel="describedby"; type="text/markdown", </sitemap.xml>; rel="sitemap"; type="application/xml"'
    );
  }
  const accept = String(req.headers.accept || "").toLowerCase();
  const wantsMarkdown = accept.includes("text/markdown") && (!accept.includes("text/html") || accept.indexOf("text/markdown") < accept.indexOf("text/html"));
  if (wantsMarkdown && !p.startsWith("/api/") && !p.startsWith("/assets/") && !p.startsWith("/icons/") && !p.startsWith("/src/")) {
    res.setHeader("Vary", "Accept");
    if (!isKnownSpaRoute(p)) {
      return res.status(404).type("text/markdown; charset=utf-8").send(`# 404 Not Found

The requested path \`${p}\` does not exist on FindMyBites.
`);
    }
    return res.type("text/markdown; charset=utf-8").send(loadLlmsMarkdown());
  }
  return next();
});
app.use(async (req, res, next) => {
  if (req.method !== "GET") return next();
  const ua = String(req.headers["user-agent"] || "");
  if (!CRAWLER_UA_RE.test(ua)) return next();
  const p = req.path || "/";
  if (p.startsWith("/api/") || p.startsWith("/assets/") || p.startsWith("/icons/") || p.startsWith("/src/") || p.startsWith("/@vite") || p.startsWith("/node_modules") || /\.(js|css|png|jpg|jpeg|webp|avif|svg|ico|json|webmanifest|xml|txt|map|woff2?)$/i.test(p)) {
    return next();
  }
  try {
    await handler(
      {
        query: {
          path: p,
          item: typeof req.query.item === "string" ? req.query.item : void 0
        }
      },
      {
        status: (code) => {
          res.status(code);
          return {
            status: () => res,
            setHeader: (k, v) => res.setHeader(k, v),
            send: (body) => res.send(body)
          };
        },
        setHeader: (k, v) => res.setHeader(k, v),
        send: (body) => res.send(body)
      }
    );
  } catch (err) {
    console.error("Crawler SSR render error:", err);
    next();
  }
});
app.post("/api/ai/event-planner", async (req, res) => {
  try {
    const guarded = await guardEventPlannerRequest(req.headers, req.body, req.ip);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds) {
        res.setHeader("Retry-After", String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }
    const result = await runJoshEventPlanner(guarded.data);
    return res.json(result);
  } catch (err) {
    console.error("AI event planner error:", err);
    return res.status(503).json({
      error: "Event Planner could not generate a plan right now. Please try again."
    });
  }
});
app.post("/api/ai/product-copy", async (req, res) => {
  try {
    const guarded = await guardProductCopyRequest(req.headers, req.body);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds) {
        res.setHeader("Retry-After", String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }
    const result = await generateProductCopy(guarded.data);
    return res.json(result);
  } catch (err) {
    console.error("AI product copy error:", err);
    return res.status(503).json({
      error: "AI Writer could not generate copy right now. Please try again."
    });
  }
});
function resolveServerBind() {
  const args = process.argv.slice(2);
  let cliPort;
  let cliHost;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--port" || arg === "-p") {
      const next = Number(args[i + 1]);
      if (Number.isInteger(next) && next > 0 && next <= 65535) {
        cliPort = next;
      }
      i += 1;
    } else if (arg.startsWith("--port=")) {
      const next = Number(arg.slice("--port=".length));
      if (Number.isInteger(next) && next > 0 && next <= 65535) {
        cliPort = next;
      }
    } else if (arg === "--host") {
      if (args[i + 1] && !args[i + 1].startsWith("-")) {
        cliHost = args[i + 1];
        i += 1;
      }
    } else if (arg.startsWith("--host=")) {
      cliHost = arg.slice("--host=".length) || void 0;
    }
  }
  const distDir = path.resolve(__dirname, "dist");
  const isProd = process.env.NODE_ENV === "production" || path.extname(__filename) === ".js" && fs2.existsSync(distDir);
  const envPort = Number(process.env.PORT);
  const port = cliPort ?? (isProd && Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : 3e3);
  const host = cliHost || "0.0.0.0";
  return { port, host, isProd };
}
async function startServer() {
  const { port, host, isProd } = resolveServerBind();
  const distDir = path.resolve(__dirname, "dist");
  const httpServer = http.createServer(app);
  if (isProd && fs2.existsSync(distDir)) {
    const srcImagesDir = path.resolve(__dirname, "src/assets/images");
    if (fs2.existsSync(srcImagesDir)) {
      app.use("/src/assets/images", express.static(srcImagesDir, { maxAge: "7d" }));
    }
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      const status = isKnownSpaRoute(req.path) ? 200 : 404;
      res.status(status).sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const wsConfig = { server: httpServer };
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : true,
        ws: wsConfig
      },
      plugins: [
        {
          name: "attach-express-ws-server",
          config() {
            return {
              server: {
                allowedHosts: true,
                hmr: hmrDisabled ? false : true,
                ws: wsConfig
              }
            };
          }
        }
      ],
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  httpServer.listen(port, host, () => {
    console.log(`FindMyBites \xD7 PimpMyParty server listening on http://${host}:${port}`);
  });
}
startServer();
