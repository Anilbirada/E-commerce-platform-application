import React, { useEffect, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { mobileApiFetch } from "../services/api";

export default function MobileHomeScreen() {
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      mobileApiFetch("/categories"),
      mobileApiFetch("/products?page_size=10"),
    ])
      .then(([catRes, prodRes]) => {
        setCategories(catRes.categories || []);
        setProducts(prodRes.items || []);
      })
      .catch((err) => setError(err.message));
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Enterprise Retail & Services</Text>
          <Text style={styles.heroSub}>
            Shop 16 categories, order Xerox & printing, or customize gifts — synced with our core backend.
          </Text>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.sectionTitle}>Categories ({categories.length})</Text>
        <View style={styles.grid}>
          {categories.map((c) => (
            <TouchableOpacity key={c.id} style={styles.catCard}>
              <Text style={styles.catName} numberOfLines={2}>{c.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Products ({products.length})</Text>
        {products.map((p) => (
          <View key={p.id} style={styles.prodCard}>
            <Text style={styles.prodName}>{p.name}</Text>
            <Text style={styles.prodPrice}>₹{p.selling_price}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F9FC" },
  scroll: { padding: 16, gap: 16 },
  hero: { backgroundColor: "#102A56", borderRadius: 16, padding: 20 },
  heroTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", marginBottom: 6 },
  heroSub: { color: "#CBD5E1", fontSize: 13 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: "#172033", marginTop: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  catCard: { width: "48%", backgroundColor: "#FFFFFF", padding: 14, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0" },
  catName: { fontSize: 13, fontWeight: "600", color: "#102A56" },
  prodCard: { backgroundColor: "#FFFFFF", padding: 14, borderRadius: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  prodName: { fontSize: 14, fontWeight: "600", color: "#172033", flex: 1 },
  prodPrice: { fontSize: 15, fontWeight: "700", color: "#2463EB" },
  error: { color: "#DC2626", fontSize: 13 },
});
