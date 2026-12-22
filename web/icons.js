import {
  Download,
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ArrowUpDown,
  Heart,
  MapPin,
  CircleDot,
  Search,
  Map,
  Compass,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Utensils,
  Landmark,
  Route,
  Clock3,
  CarFront,
  BookOpen,
  Bookmark,
  X,
  Check,
  Info,
  ShieldCheck,
  Navigation,
  Plus,
  Minus,
  SlidersHorizontal,
  Ban,
  Trash2,
  PenLine,
  Sun,
  Coffee,
  Menu,
  Camera,
  CircleHelp,
  Share2,
  ExternalLink,
  Trees,
  ChefHat,
  MapPinned,
  Milestone,
  ListFilter,
  Footprints,
  Layers,
  Navigation2,
  Soup,
  Star,
  AlertTriangle,
  CircleCheck,
} from 'lucide';
const paths = {
  Download,
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ArrowUpDown,
  Heart,
  MapPin,
  CircleDot,
  Search,
  Map,
  Compass,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Utensils,
  Landmark,
  Route,
  Clock3,
  CarFront,
  BookOpen,
  Bookmark,
  X,
  Check,
  Info,
  ShieldCheck,
  Navigation,
  Plus,
  Minus,
  SlidersHorizontal,
  Ban,
  Trash2,
  PenLine,
  Sun,
  Coffee,
  Menu,
  Camera,
  CircleHelp,
  Share2,
  ExternalLink,
  Trees,
  ChefHat,
  MapPinned,
  Milestone,
  ListFilter,
  Footprints,
  Layers,
  Navigation2,
  Soup,
  Star,
  AlertTriangle,
  CircleCheck,
};
export function icon(name, size = 20) {
  const body = paths[name]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([key, value]) => key + '="' + value + '"')
          .join(' ') +
        '/>',
    )
    .join('');
  return (
    '<svg aria-hidden="true" class="icon i-' +
    name +
    '" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    body +
    '</svg>'
  );
}
