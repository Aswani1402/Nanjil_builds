"use client";

import React, { useState, useEffect } from "react";
import { fetchApi } from "@/lib/api";

interface Category {
  id: string;
  name: string;
  subcategory_count?: number;
  subcategories_count?: number;
  material_count?: number;
  materials_count?: number;
}

interface Subcategory {
  id: string;
  name: string;
  material_count: number;
}

interface Material {
  id: string;
  material_code?: string | null;
  category_id: string;
  subcategory_id: string;
  subcategory_name?: string | null;
  category_name?: string | null;
  grade_variant?: string | null;
  aliases?: string[];
  name: string;
  spec: string | null;
  unit: string;
}

export default function CataloguePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>("");
  const [selectedSubcat, setSelectedSubcat] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [cartCount, setCartCount] = useState<number>(0);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("nb_requisition_cart");
      const cart = raw ? JSON.parse(raw) : [];
      setCartCount(Array.isArray(cart) ? cart.length : 0);
    } catch {
      setCartCount(0);
    }
  }, []);

  useEffect(() => {
    fetchApi<Category[]>("/catalogue/categories")
      .then((data) => {
        setCategories(data);
        try {
          const params = new URLSearchParams(window.location.search);
          const categoryName = params.get("category");
          if (categoryName) {
            const match = data.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
            if (match) setSelectedCat(match.id);
          }
        } catch {
          // ignore
        }
      })
      .catch((err) => console.error("Error loading categories:", err));
  }, []);

  const addToCart = (material: any) => {
    try {
      const raw = localStorage.getItem("nb_requisition_cart");
      const parsed = raw ? JSON.parse(raw) : [];
      const cart = Array.isArray(parsed) ? parsed : [];
      if (!cart.find((item: any) => item.material_id === material.id)) {
        cart.push({
          material_id: material.id,
          material_name: material.name,
          subcategory_name: material.subcategory_name || "General",
          unit: material.unit || "Unit",
          quantity: 1,
        });
      }
      localStorage.setItem("nb_requisition_cart", JSON.stringify(cart));
      setCartCount(cart.length);
      setCartNotice(`${material.name} added to requisition cart.`);
      setTimeout(() => setCartNotice(null), 2500);
    } catch {
      // ignore storage errors
    }
  };

  const clearCart = () => {
    localStorage.removeItem("nb_requisition_cart");
    setCartCount(0);
  };

  useEffect(() => {
    if (!selectedCat) {
      setSubcategories([]);
      setSelectedSubcat("");
      return;
    }
    fetchApi<{ subcategories: Subcategory[] }>(`/catalogue/categories/${selectedCat}/subcategories`)
      .then((res) => setSubcategories(res.subcategories || []))
      .catch(() => setSubcategories([]));
  }, [selectedCat]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({
      page: page.toString(),
      limit: "30",
    });
    if (selectedCat) params.append("category_id", selectedCat);
    if (selectedSubcat) params.append("subcategory_id", selectedSubcat);
    if (search) params.append("q", search);

    fetchApi<{ items: Material[]; total: number }>(`/catalogue/materials?${params.toString()}`)
      .then((res) => {
        setMaterials(res.items);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Error loading materials:", err);
        setLoading(false);
      });
  }, [selectedCat, selectedSubcat, search, page]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-[#2C2624]">Materials Catalogue</h1>
        <p className="text-sm text-[#2C2624] mt-1">
          Browse and search 6,319 verified construction material specifications across Kanyakumari.
        </p>
      </div>

      {/* Filters Strip */}
      <div className="flex flex-col sm:flex-row gap-4 bg-white p-4 rounded-xl border border-[#2C2624] shadow-sm">
        <div className="flex-1">
          <input
            type="text"
            placeholder="Search material by name or specification (e.g. Cement, TMT 12mm, Red soil)..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full px-4 py-2 border border-[#2C2624] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#2C2624]"
          />
        </div>
        <div className="w-full sm:w-64">
          <select
            value={selectedCat}
            onChange={(e) => {
              setSelectedCat(e.target.value);
              setSelectedSubcat("");
              setPage(1);
            }}
            className="w-full px-3 py-2 border border-[#2C2624] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#2C2624]"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.material_count ?? c.materials_count ?? 0})
              </option>
            ))}
          </select>
        </div>
        {subcategories.length > 0 && (
          <div className="w-full sm:w-64">
            <select
              value={selectedSubcat}
              onChange={(e) => {
                setSelectedSubcat(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 border border-[#2C2624] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#2C2624]"
            >
              <option value="">All Subcategories</option>
              {subcategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.material_count})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Materials Table */}
      <div className="bg-white rounded-xl border border-[#2C2624] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2C2624] flex justify-between items-center bg-[#FEF7EC]">
          <span className="text-xs font-semibold text-[#2C2624] uppercase tracking-wider">
            Showing {materials.length} of {total} Materials
          </span>
          <span className="text-xs text-[#2C2624]">Page {page}</span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#2C2624]">Loading verified catalogue data...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#2C2624] text-left text-sm">
              <thead className="bg-[#FEF7EC] text-[#2C2624] font-semibold text-xs uppercase">
                <tr>
                  <th className="px-6 py-3">Material ID</th>
                  <th className="px-6 py-3">Material Name</th>
                  <th className="px-6 py-3">Subcategory / Category</th>
                  <th className="px-6 py-3">Standard Unit</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C2624]">
                {materials.map((m: any) => (
                  <tr key={m.id} className="hover:bg-[#FFE1C3]/50 transition">
                    <td className="px-6 py-4 font-mono text-xs text-[#2C2624]">{m.material_code || m.id}</td>
                    <td className="px-6 py-4 font-semibold text-[#2C2624]">
                      <a href={`/catalogue/${m.id}`} className="hover:text-[#7D301A] hover:underline">
                        {m.name}
                      </a>
                      {m.grade_variant && (
                        <span className="ml-2 text-[11px] font-mono text-[#2C2624]">({m.grade_variant})</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#2C2624] font-medium max-w-md truncate">{m.subcategory_name || m.spec || "Commercial Grade"}</td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 bg-[#FEF7EC] rounded text-xs text-[#2C2624] font-medium">
                        {m.unit}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right space-x-3 whitespace-nowrap">
                      <a
                        href={`/catalogue/${m.id}`}
                        className="text-xs font-semibold text-[#2C2624] hover:text-[#2C2624] underline"
                      >
                        Vendors →
                      </a>
                      <button
                        onClick={() => addToCart(m)}
                        className="text-xs font-semibold text-[#7D301A] hover:text-[#7D301A]"
                      >
                        + Requisition
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-6 py-4 border-t border-[#2C2624] flex justify-between items-center bg-[#FEF7EC]">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 border border-[#2C2624] rounded text-xs font-medium disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-xs text-[#2C2624]">Page {page}</span>
          <button
            disabled={materials.length < 30}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 border border-[#2C2624] rounded text-xs font-medium disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      {cartNotice && (
        <div className="fixed bottom-24 right-4 z-50 px-4 py-2 bg-[#2C2624] text-white text-xs font-black uppercase border-2 border-[#2C2624] shadow-[3px_3px_0px_#B94D24]">
          ✓ {cartNotice}
        </div>
      )}

      {cartCount > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-white border-4 border-[#2C2624] shadow-[6px_6px_0px_#2C2624] p-2">
          <a
            href="/post-requirement?cart=1"
            className="px-4 py-2.5 bg-[#B94D24] text-white font-black text-xs uppercase border-2 border-[#2C2624] shadow-[2px_2px_0px_#2C2624] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none transition"
          >
            🛒 Requisition Cart ({cartCount}) → Post Requirement
          </a>
          <button
            onClick={clearCart}
            className="px-2.5 py-2 bg-white text-[#2C2624] font-black text-[10px] uppercase border-2 border-[#2C2624]"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
