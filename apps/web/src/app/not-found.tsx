import Link from "next/link";
import { Home, ShoppingBag, Phone } from "lucide-react";

export default function NotFound() {
  return (
    <div className="bg-[#F7F9FC] min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200/80 shadow-card p-8 sm:p-10 text-center space-y-5">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-50 text-[#2563EB] font-extrabold text-2xl mx-auto">
          404
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#153E75]">
          Page Not Found
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          Sorry, the page you are looking for on{" "}
          <strong className="text-[#153E75]">ADHYA FANCY GENERAL STORE</strong>{" "}
          does not exist or may have been moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] text-white font-bold text-sm hover:bg-blue-700 transition"
          >
            <Home className="w-4 h-4" /> Go to Home
          </Link>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-[#153E75] font-bold text-sm hover:bg-slate-50 transition"
          >
            <ShoppingBag className="w-4 h-4" /> Browse Products
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 transition"
          >
            <Phone className="w-4 h-4" /> Contact Support
          </Link>
        </div>
      </div>
    </div>
  );
}
