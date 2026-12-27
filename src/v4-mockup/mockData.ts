import type {
  CartItem,
  ChannelToppingRules,
  CustomerOrderRequest,
  OptionChoice,
  OptionGroup,
  OrderChannel,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ShopOrder,
  Topping,
  ToppingAvailability,
} from "../types";
import { businessDate, createOrder } from "../lib";

export interface V4CategoryItem {
  id: string;
  name: string;
}

export function createInitialV4Categories(): V4CategoryItem[] {
  return [
    { id: "recommended", name: "เมนูแนะนำ" },
    { id: "plain-diy", name: "กรีกเปล่า / D.I.Y." },
    { id: "bottled", name: "โยเกิร์ตขวด" },
    { id: "toppings-other", name: "ท็อปปิ้ง / อื่นๆ" },
  ];
}

export type V4ProductCategory = string;

export const V4_CATEGORY_LABELS: Record<string, string> = {
  all: "ทั้งหมด",
  recommended: "เมนูแนะนำ",
  "plain-diy": "กรีกเปล่า / D.I.Y.",
  bottled: "โยเกิร์ตขวด",
  "toppings-other": "ท็อปปิ้ง / อื่นๆ",
};

export const V4_KILL_SWITCH_PRESETS = [
  {
    label: "คิวหน้าร้านแน่นมาก",
    reason: "คิวหน้าร้านแน่นมาก",
    message:
      "ขณะนี้คิวหน้าร้านแน่นมาก ปิดรับคำสั่งซื้อออนไลน์ชั่วคราว กรุณาสั่งที่หน้าร้านหรือรอสักครู่",
  },
  {
    label: "วัตถุดิบหมดชั่วคราว",
    reason: "วัตถุดิบหมดชั่วคราว",
    message:
      "ขณะนี้วัตถุดิบหมดชั่วคราว ร้านปิดรับคำสั่งซื้อออนไลน์ชั่วคราว ขออภัยในความไม่สะดวก",
  },
  {
    label: "ปิดรับออเดอร์วันนี้แล้ว",
    reason: "ปิดรับออเดอร์วันนี้แล้ว",
    message: "ร้านปิดรับคำสั่งซื้อสำหรับวันนี้แล้ว ขอบคุณที่อุดหนุนครับ/ค่ะ",
  },
] as const;

export const v4DefaultToppings: Topping[] = [
  { id: "banana", name: "กล้วย", premium: false },
  { id: "orange", name: "ส้ม", premium: false },
  { id: "dragon-fruit", name: "แก้วมังกร", premium: false },
  { id: "apple", name: "แอปเปิ้ล", premium: false },
  { id: "grape", name: "องุ่น", premium: false },
  { id: "granola-banana", name: "กราโนล่ารสกล้วย", premium: false },
  { id: "granola-berry", name: "กราโนล่ารสเบอร์รี่รวม", premium: false },
  { id: "granola-chocolate", name: "กราโนล่ารสช็อกโกแลต", premium: false },
  { id: "granola-honey", name: "กราโนล่ารสน้ำผึ้ง", premium: false },
  { id: "biscoff", name: "บิสคอฟ", premium: false },
  { id: "oreo", name: "โอริโอ้บด", premium: false },
  { id: "strawberry", name: "สตรอว์เบอร์รี่", premium: true },
  { id: "blueberry", name: "บลูเบอร์รี่", premium: true },
  { id: "kiwi", name: "กีวี่", premium: true },
];

const allToppingIds = v4DefaultToppings.map((t) => t.id);
const premiumToppingIds = ["strawberry", "blueberry", "kiwi"];
const defaultGranolaOptions = ["กล้วย", "เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"];

const storefrontRules: ChannelToppingRules = {
  allowDuplicateToppings: true,
  premiumIncludedSurcharge: 5,
  allowedExtraToppingIds: allToppingIds,
  extraNormalPrice: 10,
  extraPremiumPrice: 15,
};

const platformRules: ChannelToppingRules = {
  allowDuplicateToppings: false,
  premiumIncludedSurcharge: 10,
  allowedExtraToppingIds: allToppingIds,
  extraNormalPrice: 10,
  extraPremiumPrice: 10,
};

const baseChannelRules = {
  storefront: storefrontRules,
  platform: platformRules,
};

/**
 * Exact 21 Production V3 products (18 snapshot items synced with PR #35
 * canonical names & walk-in prices + 3 Recommended Menu items).
 * Strictly preserves exact platform prices including:
 * - `product-1797421881561` (Greek 250g. - Original): Grab = 159, Lineman = 189
 * - `apple-ohlala`: Walk-in = 69, Lineman = 89, Grab = 89
 */
export function createInitialV4Products(): Product[] {
  return [
    {
      id: "oreo-greek",
      name: "Oreo Greek",
      price: 69,
      emoji: "🍪",
      description: ["กรีกโยเกิร์ต", "โอริโอ้", "แถมฟรี! น้ำผึ้ง"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 69, Openchat: 69, Lineman: 89, Grab: 89 },
      channelRules: baseChannelRules,
    },
    {
      id: "biscoff-greek",
      name: "Biscoff Greek",
      price: 69,
      emoji: "🍪",
      description: ["กรีกโยเกิร์ต", "บิสคอฟ", "แถมฟรี! น้ำผึ้ง"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 69, Openchat: 69, Lineman: 89, Grab: 89 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1797918771925",
      name: "Strawberry Biscoff",
      price: 79,
      emoji: "🍓🍪",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "สตรอว์เบอร์รี่สด",
        "บิสคอฟ 1 ชิ้น",
        "แถมฟรี! น้ำผึ้ง",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 79, Openchat: 79, Lineman: 99, Grab: 99 },
      channelRules: baseChannelRules,
    },
    {
      id: "apple-ohlala",
      name: "Apple Ohlala",
      price: 69,
      emoji: "🍎",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "แอปเปิ้ล",
        "น้ำผึ้ง",
        "กราโนล่า",
      ],
      optionMode: "granola",
      includedToppings: 0,
      maxSelectedOptions: 1,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: [],
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 69, Openchat: 69, Lineman: 89, Grab: 89 },
      channelRules: baseChannelRules,
    },
    {
      id: "healthy-banana",
      name: "Healthy Banana",
      price: 79,
      emoji: "🍌",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "กล้วย",
        "น้ำผึ้ง",
        "บิสคอฟ 1 ชิ้น",
        "กราโนล่า",
      ],
      optionMode: "granola",
      includedToppings: 0,
      maxSelectedOptions: 1,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: [],
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 79, Openchat: 79, Lineman: 99, Grab: 99 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1797941466320",
      name: "Berry Shine",
      price: 99,
      emoji: "🍇🍓🫐",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "สตรอว์เบอร์รี่ · บลูเบอร์รี่ · องุ่น",
        "แถมฟรี! น้ำผึ้ง",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: ["เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"],
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 99, Openchat: 99, Lineman: 119, Grab: 119 },
      channelRules: baseChannelRules,
      // Per-item custom override example (-15฿ fixed discount across channels)
      promotion: {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 15 },
          lineman: { enabled: true, type: "fixed_baht", value: 15 },
          grab: { enabled: true, type: "fixed_baht", value: 15 },
        },
      },
    },
    {
      id: "product-1785161728686",
      name: "Banana cream pie",
      price: 79,
      emoji: "🍪🍌",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "กล้วยหอม",
        "บิสคอฟบด",
        "แถมฟรี! คอร์นเฟลกส์",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 79, Openchat: 79, Lineman: 99, Grab: 99 },
      channelRules: baseChannelRules,
    },
    {
      id: "strawberry-cream-pie",
      name: "Strawberry cream pie",
      price: 89,
      emoji: "🍓🥧",
      description: [
        "กรีกโยเกิร์ต รสวนิลา",
        "สตรอว์เบอร์รี่",
        "บิสคอฟบด",
        "แถมฟรี! คอร์นเฟลก",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 89, Openchat: 89, Lineman: 109, Grab: 109 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1787417673920",
      name: "Very Berry (3 ใบเถา)",
      price: 104,
      emoji: "🍓🫐🥝",
      description: ["กรีกโยเกิร์ต", "สตรอว์เบอร์รี่", "บลูเบอร์รี่", "กีวี่"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 104, Openchat: 104, Lineman: 129, Grab: 129 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1785317283549",
      name: "Oh Brownie",
      price: 69,
      emoji: "🍫",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "บราวนี่ · โอริโอ้บด",
        "แถมฟรี! น้ำผึ้ง",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 69, Openchat: 69, Lineman: 89, Grab: 89 },
      channelRules: baseChannelRules,
    },
    {
      id: "plain-greek",
      name: "Greek 1 Scoop",
      price: 59,
      emoji: "🥣",
      description: ["กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)", "คอร์นเฟลกส์", "น้ำผึ้ง"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: [],
      availableToppingIds: [],
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 59, Openchat: 59, Lineman: 79, Grab: 79 },
      channelRules: baseChannelRules,
      // Opt-out example: excluded from store-wide promo
      promotion: {
        inheritStoreDiscount: false,
        overrideMode: "none",
      },
    },
    {
      id: "product-1798028270099",
      name: "Size S (1 scoop)",
      price: 59,
      emoji: "🥰",
      description: ["กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)", "คอร์นเฟลกส์", "น้ำผึ้ง"],
      optionMode: "toppings",
      includedToppings: 0,
      maxSelectedOptions: 10,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 59, Openchat: 59, Lineman: 0, Grab: 0 },
      channelRules: baseChannelRules,
    },
    {
      id: "size-s",
      name: "Size S",
      price: 89,
      emoji: "🍧",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "เลือกท็อปปิ้ง 3 อย่าง",
        "แถมฟรี! คอร์นเฟลกส์ + น้ำผึ้ง",
      ],
      optionMode: "toppings",
      includedToppings: 3,
      maxSelectedOptions: 10,
      granolaOptions: [],
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 89, Openchat: 89, Lineman: 109, Grab: 109 },
      channelRules: baseChannelRules,
    },
    {
      id: "size-m",
      name: "Size M",
      price: 99,
      emoji: "🍨",
      description: [
        "กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
        "เลือกท็อปปิ้ง 4 อย่าง",
        "แถมฟรี! คอร์นเฟลกส์ + น้ำผึ้ง",
      ],
      optionMode: "toppings",
      includedToppings: 4,
      maxSelectedOptions: 10,
      granolaOptions: [],
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 99, Openchat: 99, Lineman: 119, Grab: 119 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1797421881561",
      name: "Greek 250g. - Original",
      price: 159,
      emoji: "🥣",
      description: [
        "กรีกโยเกิร์ตเปล่า รสธรรมชาติ 250 กรัม",
        "แถมฟรี! ช้อนตัก + ถุงเก็บความเย็น",
      ],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      // Explicitly preserves Production Grab = 159 (not 189)
      channelPrices: { หน้าร้าน: 159, Openchat: 159, Lineman: 189, Grab: 159 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1797421958801",
      name: "Greek 250g. - Vanilla",
      price: 169,
      emoji: "🍦",
      description: ["กรีกโยเกิร์ตเปล่า รสวนิลา 250 กรัม"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 169, Openchat: 169, Lineman: 204, Grab: 204 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1787834902751",
      name: "เพิ่มกรีก 1 Scoop",
      price: 49,
      emoji: "🧊",
      description: ["เพิ่มกรีกโยเกิร์ต 1 สกู๊ป"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 49, Openchat: 49, Lineman: 69, Grab: 69 },
      channelRules: baseChannelRules,
    },
    {
      id: "plain-granola",
      name: "ทอปปิ้งเพิ่มเติม",
      price: 10,
      emoji: "🥜",
      description: ["กราโนล่า/ท็อปปิ้งเปล่า 1 ถ้วย", "เลือกรสชาติ 1 รส"],
      optionMode: "granola",
      includedToppings: 0,
      maxSelectedOptions: 1,
      granolaOptions: [
        "กราโนล่าน้ำผึ้ง",
        "กราโนล่าเบอร์รี่รวม",
        "กราโนล่าชอคโกแลต",
        "น้ำผึ้งเปล่า",
        "บราวนี่",
        "โอริโอ้บด",
        "บิสคอฟ(ชิ้น)",
        "บิสคอฟ(บด)",
      ],
      availableToppingIds: [],
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: true,
      channelPrices: { หน้าร้าน: 10, Openchat: 10, Lineman: 10, Grab: 10 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1784981471495",
      name: "คอร์นเฟลกส์",
      price: 35,
      emoji: "🌽",
      description: ["คอร์นเฟลกส์เพิ่มพิเศษ"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 35, Openchat: 0, Lineman: 0, Grab: 0 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1790339015506",
      name: "Strawberry Yogurt",
      price: 35,
      emoji: "🍓",
      description: ["โยเกิร์ตสตรอว์เบอร์รี่พร้อมดื่ม 1 ขวด"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 35, Openchat: 35, Lineman: 49, Grab: 49 },
      channelRules: baseChannelRules,
    },
    {
      id: "product-1790339103606",
      name: "Set Strawberry Yogurt (3 ขวด)",
      price: 100,
      emoji: "🍓🍼",
      description: ["เซ็ตโยเกิร์ตสตรอว์เบอร์รี่ 3 ขวด คุ้มกว่า"],
      optionMode: "none",
      includedToppings: 0,
      maxSelectedOptions: 0,
      granolaOptions: defaultGranolaOptions,
      availableToppingIds: allToppingIds,
      premiumToppingIds,
      premiumIncludedSurcharge: 5,
      extraNormalPrice: 10,
      extraPremiumPrice: 15,
      active: true,
      supportsSeparatedToppingPackaging: false,
      channelPrices: { หน้าร้าน: 100, Openchat: 100, Lineman: 135, Grab: 135 },
      channelRules: baseChannelRules,
    },
  ];
}

const RECOMMENDED_IDS = new Set([
  "oreo-greek",
  "biscoff-greek",
  "product-1797918771925",
  "apple-ohlala",
  "healthy-banana",
  "product-1797941466320",
  "product-1785161728686",
  "strawberry-cream-pie",
  "product-1787417673920",
  "product-1785317283549",
]);

const BOTTLED_IDS = new Set(["product-1790339015506", "product-1790339103606"]);
const TOPPINGS_OTHER_IDS = new Set([
  "plain-granola",
  "product-1784981471495",
  "product-1787834902751",
]);

export function getProductCategory(product: Product): V4ProductCategory {
  if (BOTTLED_IDS.has(product.id)) return "bottled";
  if (TOPPINGS_OTHER_IDS.has(product.id)) return "toppings-other";
  if (RECOMMENDED_IDS.has(product.id)) return "recommended";
  return "plain-diy";
}

export function createInitialV4ProductCategoryMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const product of createInitialV4Products()) {
    map[product.id] = getProductCategory(product);
  }
  return map;
}

export type V4ChoiceLibraryItem = OptionChoice;

export interface V4OptionGroupConfig extends Omit<OptionGroup, "choices"> {
  memberChoiceIds: string[];
}

export function createInitialV4ChoiceLibrary(): V4ChoiceLibraryItem[] {
  const toppingChoices: V4ChoiceLibraryItem[] = v4DefaultToppings.map(
    (t, index) => ({
      id: t.id,
      name: t.name,
      active: true,
      displayOrder: index,
      classification: t.premium ? "premium" : "normal",
      surcharge: 0,
      availabilityId: t.id,
      everUsed: true,
    }),
  );

  const granolaChoices: V4ChoiceLibraryItem[] = [
    { id: "กล้วย", name: "กล้วย", availabilityId: "granola-banana" },
    { id: "เบอร์รี่รวม", name: "เบอร์รี่รวม", availabilityId: "granola-berry" },
    { id: "ช็อกโกแลต", name: "ช็อกโกแลต", availabilityId: "granola-chocolate" },
    { id: "น้ำผึ้ง", name: "น้ำผึ้ง", availabilityId: "granola-honey" },
    {
      id: "กราโนล่าน้ำผึ้ง",
      name: "กราโนล่าน้ำผึ้ง",
      availabilityId: "granola-honey",
    },
    {
      id: "กราโนล่าเบอร์รี่รวม",
      name: "กราโนล่าเบอร์รี่รวม",
      availabilityId: "granola-berry",
    },
    {
      id: "กราโนล่าชอคโกแลต",
      name: "กราโนล่าชอคโกแลต",
      availabilityId: "granola-chocolate",
    },
    { id: "น้ำผึ้งเปล่า", name: "น้ำผึ้งเปล่า", availabilityId: "granola-honey" },
    { id: "บราวนี่", name: "บราวนี่", availabilityId: "biscoff" },
    { id: "โอริโอ้บด", name: "โอริโอ้บด", availabilityId: "oreo" },
    { id: "บิสคอฟ(ชิ้น)", name: "บิสคอฟ(ชิ้น)", availabilityId: "biscoff" },
    { id: "บิสคอฟ(บด)", name: "บิสคอฟ(บด)", availabilityId: "biscoff" },
  ].map((c, index) => ({
    ...c,
    active: true,
    displayOrder: toppingChoices.length + index,
    classification: "normal" as const,
    surcharge: 0,
    everUsed: true,
  }));

  return [...toppingChoices, ...granolaChoices];
}

export function createInitialV4OptionGroupConfigs(): V4OptionGroupConfig[] {
  return [
    {
      id: "toppings",
      displayName: "ท็อปปิ้ง",
      active: true,
      displayOrder: 10,
      required: true,
      minSelections: 0,
      maxSelections: 10,
      allowDuplicates: true,
      pricingMode: "legacy-topping",
      memberChoiceIds: v4DefaultToppings.map((t) => t.id),
    },
    {
      id: "granola-flavour",
      displayName: "รสกราโนล่า",
      active: true,
      displayOrder: 20,
      required: true,
      minSelections: 1,
      maxSelections: 1,
      allowDuplicates: false,
      pricingMode: "choice-surcharge",
      memberChoiceIds: [
        "กล้วย",
        "เบอร์รี่รวม",
        "ช็อกโกแลต",
        "น้ำผึ้ง",
        "กราโนล่าน้ำผึ้ง",
        "กราโนล่าเบอร์รี่รวม",
        "กราโนล่าชอคโกแลต",
        "น้ำผึ้งเปล่า",
        "บราวนี่",
        "โอริโอ้บด",
        "บิสคอฟ(ชิ้น)",
        "บิสคอฟ(บด)",
      ],
    },
  ];
}

export function materializeV4OptionGroups(
  configs: V4OptionGroupConfig[],
  library: V4ChoiceLibraryItem[],
): OptionGroup[] {
  const byChoiceId = new Map(library.map((c) => [c.id, c]));
  return [...configs]
    .sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id))
    .map((cfg) => {
      const seen = new Set<string>();
      const choices: OptionChoice[] = [];
      for (const cid of cfg.memberChoiceIds) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const found = byChoiceId.get(cid);
        if (!found) continue;
        choices.push({ ...found, displayOrder: choices.length });
      }
      const { memberChoiceIds: _memberChoiceIds, ...rest } = cfg;
      void _memberChoiceIds;
      return { ...rest, choices };
    });
}

export function createInitialV4OptionGroups(): OptionGroup[] {
  return materializeV4OptionGroups(
    createInitialV4OptionGroupConfigs(),
    createInitialV4ChoiceLibrary(),
  );
}

export function createInitialV4Promotions(): PromotionsSettings {
  return {
    storePromotion: {
      enabled: true,
      applyToToppings: false,
      schedule: { mode: "manual" },
      channels: {
        walkInQr: { enabled: true, type: "percent", value: 10 },
        lineman: { enabled: true, type: "percent", value: 10 },
        grab: { enabled: true, type: "percent", value: 10 },
      },
    },
    choicePromotions: {
      strawberry: {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 5 },
          lineman: { enabled: true, type: "fixed_baht", value: 5 },
          grab: { enabled: true, type: "fixed_baht", value: 5 },
        },
      },
    },
  };
}

export function createInitialV4PackagingPricing(): SeparatedPackagingPricing {
  return {
    walkInQr: 0,
    lineman: 5,
    grab: 5,
  };
}

export function createInitialV4Availability(): ToppingAvailability {
  return {
    kiwi: false,
  };
}

function isoMinutesAgo(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function isoTodayAt(hour: number, minute: number): string {
  const dateStr = businessDate();
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${dateStr}T${hh}:${mm}:00+07:00`).toISOString();
}

function makeItem(
  id: string,
  productId: string,
  productName: string,
  channel: OrderChannel,
  originalUnit: number,
  unitPrice: number,
  quantity: number,
  selectedOptions: string[],
  selectedOptionIds: string[],
  toppingPackaging: "included" | "separated",
  packagingSurchargePerUnit: number,
  promoSource: "store_default" | "item_override" | "none",
  promoType: "percent" | "fixed_baht" | null,
  promoValue: number,
): CartItem {
  const discountAmount = Math.max(0, originalUnit - unitPrice);
  return {
    id,
    productId,
    productName,
    basePrice: originalUnit - packagingSurchargePerUnit,
    selectedOptions,
    selectedOptionIds,
    quantity,
    unitPrice,
    selectedChannel: channel,
    toppingPackaging,
    toppingPackagingLabel:
      toppingPackaging === "separated" ? "แยกท็อปปิ้ง" : "ใส่ท็อปปิ้งเลย",
    packagingSurchargePerUnit,
    packagingSurchargeTotal: packagingSurchargePerUnit * quantity,
    lineTotal: unitPrice * quantity,
    originalUnitPrice: originalUnit,
    discountAmount,
    finalUnitPrice: unitPrice,
    appliedPromotion: {
      source: promoSource,
      type: promoType,
      value: promoValue,
      channel:
        channel === "Lineman"
          ? "lineman"
          : channel === "Grab"
            ? "grab"
            : "walkInQr",
    },
  };
}

export function createInitialV4Orders(): ShopOrder[] {
  const todayKey = businessDate().replaceAll("-", "");

  const active: ShopOrder[] = [
    {
      ...createOrder(
        {
          customerName: "คุณมายด์ (โต๊ะ 2)",
          channel: "หน้าร้าน",
          paymentMethod: "สด",
          items: [
            makeItem(
              "q11-1",
              "size-s",
              "Size S",
              "หน้าร้าน",
              94,
              85,
              1,
              ["สตรอว์เบอร์รี่", "บิสคอฟ", "กราโนล่ารสน้ำผึ้ง"],
              ["strawberry", "biscoff", "granola-honey"],
              "separated",
              0,
              "store_default",
              "percent",
              10,
            ),
            makeItem(
              "q11-2",
              "apple-ohlala",
              "Apple Ohlala",
              "หน้าร้าน",
              69,
              62,
              1,
              ["กราโนล่ารสช็อกโกแลต"],
              ["ช็อกโกแลต"],
              "included",
              0,
              "store_default",
              "percent",
              10,
            ),
          ],
        },
        `${todayKey}-011`,
        "Q011",
        "staff-demo",
      ),
      createdAt: isoMinutesAgo(2),
      updatedAt: isoMinutesAgo(2),
    },
    {
      ...createOrder(
        {
          customerName: "LM-4821",
          channel: "Lineman",
          paymentMethod: "Platform",
          items: [
            makeItem(
              "q12-1",
              "size-m",
              "Size M",
              "Lineman",
              134,
              123,
              1,
              ["บลูเบอร์รี่", "บิสคอฟ", "กล้วย", "กราโนล่ารสน้ำผึ้ง"],
              ["blueberry", "biscoff", "banana", "granola-honey"],
              "separated",
              5,
              "store_default",
              "percent",
              10,
            ),
            makeItem(
              "q12-2",
              "product-1790339015506",
              "Strawberry Yogurt",
              "Lineman",
              49,
              45,
              2,
              [],
              [],
              "included",
              0,
              "store_default",
              "percent",
              10,
            ),
          ],
        },
        `${todayKey}-012`,
        "Q012",
        "staff-demo",
      ),
      createdAt: isoMinutesAgo(8),
      updatedAt: isoMinutesAgo(8),
    },
    {
      ...createOrder(
        {
          customerName: "GR-9015",
          channel: "Grab",
          paymentMethod: "Platform",
          items: [
            makeItem(
              "q13-1",
              "product-1797941466320",
              "Berry Shine",
              "Grab",
              124,
              109,
              1,
              [],
              [],
              "separated",
              5,
              "item_override",
              "fixed_baht",
              15,
            ),
            makeItem(
              "q13-2",
              "product-1797421881561",
              "Greek 250g. - Original",
              "Grab",
              159,
              143,
              1,
              [],
              [],
              "included",
              0,
              "store_default",
              "percent",
              10,
            ),
          ],
        },
        `${todayKey}-013`,
        "Q013",
        "staff-demo",
      ),
      createdAt: isoMinutesAgo(16),
      updatedAt: isoMinutesAgo(16),
    },
    {
      ...createOrder(
        {
          customerName: "คุณต้น (OpenChat)",
          channel: "Openchat",
          paymentMethod: "โอน",
          items: [
            makeItem(
              "q14-1",
              "healthy-banana",
              "Healthy Banana",
              "Openchat",
              79,
              71,
              2,
              ["กราโนล่ารสกล้วย"],
              ["กล้วย"],
              "separated",
              0,
              "store_default",
              "percent",
              10,
            ),
          ],
        },
        `${todayKey}-014`,
        "Q014",
        "staff-demo",
      ),
      createdAt: isoMinutesAgo(4),
      updatedAt: isoMinutesAgo(4),
    },
  ];

  const completedSeeds: Array<{
    seq: number;
    hour: number;
    min: number;
    name: string;
    channel: OrderChannel;
    pay: ShopOrder["paymentMethod"];
    status: "completed" | "cancelled";
    items: CartItem[];
  }> = [
    {
      seq: 1,
      hour: 9,
      min: 18,
      name: "คุณฝน",
      channel: "หน้าร้าน",
      pay: "สด",
      status: "completed",
      items: [
        makeItem("h1-1", "apple-ohlala", "Apple Ohlala", "หน้าร้าน", 69, 62, 1, ["น้ำผึ้ง"], ["น้ำผึ้ง"], "included", 0, "store_default", "percent", 10),
        makeItem("h1-2", "product-1790339015506", "Strawberry Yogurt", "หน้าร้าน", 35, 32, 1, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 2,
      hour: 9,
      min: 42,
      name: "LM-4790",
      channel: "Lineman",
      pay: "Platform",
      status: "completed",
      items: [
        makeItem("h2-1", "size-s", "Size S", "Lineman", 114, 104, 1, ["กล้วย", "บิสคอฟ", "กราโนล่ารสน้ำผึ้ง"], ["banana", "biscoff", "granola-honey"], "separated", 5, "store_default", "percent", 10),
        makeItem("h2-2", "oreo-greek", "Oreo Greek", "Lineman", 89, 81, 1, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 3,
      hour: 10,
      min: 12,
      name: "คุณเบนซ์",
      channel: "หน้าร้าน",
      pay: "โอน",
      status: "completed",
      items: [
        makeItem("h3-1", "product-1797421881561", "Greek 250g. - Original", "หน้าร้าน", 159, 143, 1, [], [], "separated", 0, "store_default", "percent", 10),
        makeItem("h3-2", "plain-greek", "Greek 1 Scoop", "หน้าร้าน", 59, 59, 1, [], [], "included", 0, "none", null, 0),
      ],
    },
    {
      seq: 4,
      hour: 10,
      min: 39,
      name: "GR-8982",
      channel: "Grab",
      pay: "Platform",
      status: "completed",
      items: [
        makeItem("h4-1", "strawberry-cream-pie", "Strawberry cream pie", "Grab", 114, 103, 2, [], [], "separated", 5, "store_default", "percent", 10),
      ],
    },
    {
      seq: 5,
      hour: 11,
      min: 5,
      name: "คุณแพร",
      channel: "Openchat",
      pay: "โอน",
      status: "completed",
      items: [
        makeItem("h5-1", "product-1790339103606", "Set Strawberry Yogurt (3 ขวด)", "Openchat", 100, 90, 2, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 6,
      hour: 11,
      min: 33,
      name: "LM-4801",
      channel: "Lineman",
      pay: "Platform",
      status: "completed",
      items: [
        makeItem("h6-1", "product-1787417673920", "Very Berry (3 ใบเถา)", "Lineman", 134, 122, 1, [], [], "separated", 5, "store_default", "percent", 10),
        makeItem("h6-2", "biscoff-greek", "Biscoff Greek", "Lineman", 89, 81, 1, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 7,
      hour: 12,
      min: 8,
      name: "คุณออย (โครงการ)",
      channel: "หน้าร้าน",
      pay: "โครงการ",
      status: "completed",
      items: [
        makeItem("h7-1", "product-1797918771925", "Strawberry Biscoff", "หน้าร้าน", 79, 71, 2, [], [], "separated", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 8,
      hour: 12,
      min: 44,
      name: "GR-8994",
      channel: "Grab",
      pay: "Platform",
      status: "completed",
      items: [
        makeItem("h8-1", "size-m", "Size M", "Grab", 124, 112, 1, ["แอปเปิ้ล", "องุ่น", "บิสคอฟ", "กราโนล่าเบอร์รี่รวม"], ["apple", "grape", "biscoff", "granola-berry"], "separated", 5, "store_default", "percent", 10),
        makeItem("h8-2", "product-1785317283549", "Oh Brownie", "Grab", 89, 80, 1, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
    {
      seq: 9,
      hour: 13,
      min: 20,
      name: "คุณนนท์",
      channel: "หน้าร้าน",
      pay: "สด",
      status: "completed",
      items: [
        makeItem("h9-1", "product-1797941466320", "Berry Shine", "หน้าร้าน", 99, 84, 1, [], [], "included", 0, "item_override", "fixed_baht", 15),
      ],
    },
    {
      seq: 10,
      hour: 13,
      min: 55,
      name: "LM-4810",
      channel: "Lineman",
      pay: "Platform",
      status: "cancelled",
      items: [
        makeItem("h10-1", "product-1797421958801", "Greek 250g. - Vanilla", "Lineman", 204, 184, 1, [], [], "included", 0, "store_default", "percent", 10),
      ],
    },
  ];

  const history: ShopOrder[] = completedSeeds.map((seed) => {
    const padded = String(seed.seq).padStart(3, "0");
    const ts = isoTodayAt(seed.hour, seed.min);
    const base = createOrder(
      {
        customerName: seed.name,
        channel: seed.channel,
        paymentMethod: seed.pay,
        items: seed.items,
      },
      `${todayKey}-${padded}`,
      `Q${padded}`,
      "staff-demo",
    );
    return {
      ...base,
      status: seed.status,
      createdAt: ts,
      updatedAt: ts,
      ...(seed.status === "completed" ? { completedAt: ts } : { cancelledAt: ts }),
    };
  });

  // Historical orders spanning earlier this week, earlier this month, earlier this year, and last year
  const makeHistorical = (
    dateStr: string,
    seq: number,
    hour: number,
    minute: number,
    name: string,
    channel: OrderChannel,
    pay: ShopOrder["paymentMethod"],
    items: CartItem[],
  ): ShopOrder => {
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    const ts = new Date(`${dateStr}T${hh}:${mm}:00+07:00`).toISOString();
    const padded = String(seq).padStart(3, "0");
    const base = createOrder(
      { customerName: name, channel, paymentMethod: pay, items },
      `${dateStr.replaceAll("-", "")}-${padded}`,
      `Q${padded}`,
      "staff-demo",
    );
    return {
      ...base,
      businessDate: dateStr,
      status: "completed",
      createdAt: ts,
      updatedAt: ts,
      completedAt: ts,
    };
  };

  const todayStr = businessDate();
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const shiftDate = (daysAgo: number) => {
    const dt = new Date(Date.UTC(ty, tm - 1, td));
    dt.setUTCDate(dt.getUTCDate() - daysAgo);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  };
  const currentDow = new Date(Date.UTC(ty, tm - 1, td)).getUTCDay();
  const daysFromMon = currentDow === 0 ? 6 : currentDow - 1;
  const historical: ShopOrder[] = [];

  // Earlier this week (if today isn't Monday)
  if (daysFromMon >= 1) {
    const weekDate = shiftDate(Math.min(2, daysFromMon));
    historical.push(
      makeHistorical(weekDate, 21, 11, 15, "คุณพลอย (สัปดาห์นี้)", "หน้าร้าน", "โอน", [
        makeItem("hw-1", "size-m", "Size M", "หน้าร้าน", 99, 89, 2, ["สตรอว์เบอร์รี่", "บิสคอฟ", "กล้วย", "กราโนล่ารสน้ำผึ้ง"], ["strawberry", "biscoff", "banana", "granola-honey"], "separated", 0, "store_default", "percent", 10),
      ]),
      makeHistorical(weekDate, 22, 14, 20, "LM-4510", "Lineman", "Platform", [
        makeItem("hw-2", "apple-ohlala", "Apple Ohlala", "Lineman", 89, 81, 2, ["น้ำผึ้ง"], ["น้ำผึ้ง"], "included", 0, "store_default", "percent", 10),
      ]),
    );
  }

  // Earlier this month (day 05 if today > 05)
  if (td > 5) {
    const monthDate = `${String(ty)}-${String(tm).padStart(2, "0")}-05`;
    historical.push(
      makeHistorical(monthDate, 31, 10, 45, "คุณโบว์ (เดือนนี้)", "Openchat", "โอน", [
        makeItem("hm-1", "product-1790339103606", "Set Strawberry Yogurt (3 ขวด)", "Openchat", 100, 90, 2, [], [], "included", 0, "store_default", "percent", 10),
      ]),
      makeHistorical(monthDate, 32, 15, 30, "GR-7720", "Grab", "Platform", [
        makeItem("hm-2", "product-1797421881561", "Greek 250g. - Original", "Grab", 159, 143, 2, [], [], "separated", 5, "store_default", "percent", 10),
      ]),
    );
  }

  // Earlier this year (previous month in same year)
  if (tm > 1) {
    const earlierMonth = String(Math.max(1, tm - 2)).padStart(2, "0");
    const yearDate = `${ty}-${earlierMonth}-14`;
    historical.push(
      makeHistorical(yearDate, 41, 12, 10, "คุณเจ (ปีนี้)", "หน้าร้าน", "สด", [
        makeItem("hy-1", "product-1797941466320", "Berry Shine", "หน้าร้าน", 99, 84, 3, [], [], "included", 0, "item_override", "fixed_baht", 15),
      ]),
      makeHistorical(yearDate, 42, 16, 5, "LM-3120", "Lineman", "Platform", [
        makeItem("hy-2", "strawberry-cream-pie", "Strawberry cream pie", "Lineman", 109, 99, 2, [], [], "separated", 5, "store_default", "percent", 10),
      ]),
    );
  }

  // Previous year (for All Time > This Year)
  const prevYearDate = `${ty - 1}-11-18`;
  historical.push(
    makeHistorical(prevYearDate, 51, 13, 40, "คุณนัท (ปีที่แล้ว)", "หน้าร้าน", "โอน", [
      makeItem("ha-1", "product-1797421958801", "Greek 250g. - Vanilla", "หน้าร้าน", 169, 152, 2, [], [], "included", 0, "store_default", "percent", 10),
      makeItem("ha-2", "oreo-greek", "Oreo Greek", "หน้าร้าน", 69, 62, 2, [], [], "included", 0, "store_default", "percent", 10),
    ]),
    makeHistorical(prevYearDate, 52, 17, 10, "GR-5501", "Grab", "Platform", [
      makeItem("ha-3", "product-1787417673920", "Very Berry (3 ใบเถา)", "Grab", 129, 116, 2, [], [], "separated", 5, "store_default", "percent", 10),
    ]),
  );

  return [...active, ...history, ...historical];
}

export function createInitialV4CustomerRequests(): CustomerOrderRequest[] {
  const req1Items: CartItem[] = [
    makeItem(
      "qr1-1",
      "size-s",
      "Size S",
      "หน้าร้าน",
      94,
      85,
      1,
      ["สตรอว์เบอร์รี่", "บิสคอฟ", "โอริโอ้บด"],
      ["strawberry", "biscoff", "oreo"],
      "separated",
      0,
      "store_default",
      "percent",
      10,
    ),
  ];
  const req2Items: CartItem[] = [
    makeItem(
      "qr2-1",
      "strawberry-cream-pie",
      "Strawberry cream pie",
      "หน้าร้าน",
      89,
      80,
      1,
      [],
      [],
      "included",
      0,
      "store_default",
      "percent",
      10,
    ),
    makeItem(
      "qr2-2",
      "product-1790339015506",
      "Strawberry Yogurt",
      "หน้าร้าน",
      35,
      32,
      1,
      [],
      [],
      "included",
      0,
      "store_default",
      "percent",
      10,
    ),
  ];
  return [
    {
      schemaVersion: 2,
      id: "req-qr-101",
      ownerUid: "anon-demo-101",
      status: "รอร้านยืนยัน",
      channel: "หน้าร้าน",
      customerName: "พี่เจนนี่",
      customerNote: "ขอน้ำผึ้งแยกน้อยๆ ค่ะ",
      items: req1Items,
      subtotal: 85,
      total: 85,
      itemCount: 1,
      createdAt: isoMinutesAgo(3),
      updatedAt: isoMinutesAgo(3),
    },
    {
      schemaVersion: 2,
      id: "req-qr-102",
      ownerUid: "anon-demo-102",
      status: "รอร้านยืนยัน",
      channel: "หน้าร้าน",
      customerName: "น้องปริม",
      customerNote: "รับหน้าร้านอีก 10 นาที",
      items: req2Items,
      subtotal: 112,
      total: 112,
      itemCount: 2,
      createdAt: isoMinutesAgo(6),
      updatedAt: isoMinutesAgo(6),
    },
  ];
}
