import {
  Baby,
  Bus,
  Car,
  Clapperboard,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  House,
  type LucideIcon,
  Plane,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Utensils,
  Wallet,
  Zap,
} from "lucide-react";

// Categories can be renamed, so icons go by words in the name, in English or
// Malay. The first match wins.
const ICONS: [RegExp, LucideIcon][] = [
  [/grocer|barang dapur|runcit/i, ShoppingCart],
  [/dining|eating|food|restaurant|makan/i, Utensils],
  [/public transport|e-hailing|\bbus\b|train/i, Bus],
  [/petrol|toll|\bcar\b|motor|parking|transport|kereta|minyak/i, Car],
  [/phone|internet|telefon/i, Smartphone],
  [/bill|utilit|electric|elektrik/i, Zap],
  [/health|medical|clinic|kesihatan|ubat/i, HeartPulse],
  [/kids|child|family|baby|anak|keluarga/i, Baby],
  [/education|school|sekolah|pendidikan/i, GraduationCap],
  [/entertain|movie|hiburan/i, Clapperboard],
  [/travel|holiday|trip|cuti/i, Plane],
  [/insurance|takaful|insurans/i, Shield],
  [/zakat|donation|charity|sedekah|derma/i, HandHeart],
  [/personal care|beauty/i, Sparkles],
  [/gift|hadiah/i, Gift],
  [/shopping|clothes|beli-belah|pakaian/i, ShoppingBag],
  [/home|house|rent|rumah|sewa/i, House],
  [/salary|gaji|bonus/i, Wallet],
];

export function categoryIcon(name: string | null | undefined): LucideIcon | null {
  return (name && ICONS.find(([words]) => words.test(name))?.[1]) || null;
}
