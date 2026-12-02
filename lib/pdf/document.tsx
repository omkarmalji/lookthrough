import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";

const styles = StyleSheet.create({
  page: { padding: 42, fontFamily: "Helvetica", color: "#1c1c1a", fontSize: 10, lineHeight: 1.45 },
  masthead: { fontSize: 9, color: "#1f5e4a", marginBottom: 7 },
  heading: { fontSize: 25, fontFamily: "Times-Roman", marginBottom: 8 },
  date: { marginBottom: 10, color: "#5e5d58" },
  section: { paddingTop: 8, paddingBottom: 8, borderTopWidth: 1, borderColor: "#e7e5df" },
  title: { fontFamily: "Times-Roman", fontSize: 14, marginBottom: 4 },
  line: { marginBottom: 4 },
  footer: { marginTop: 16, paddingTop: 8, borderTopWidth: 1, color: "#5e5d58", borderColor: "#e7e5df", fontSize: 8 },
});

function pdfText(text: string) {
  return text.replace(/\u20b9/g, "INR ").replace(/[\u2013\u2014]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}

export async function documentResponse(input: {
  file: string; title: string; date?: string; intro?: string; sections: { title?: string; lines: string[] }[]; footer: string[];
}) {
  const buffer = await renderToBuffer(<Document title={input.title}>
    <Page size="A4" style={styles.page}>
      <Text style={styles.masthead}>Lookthrough</Text>
      <Text style={styles.heading}>{pdfText(input.title)}</Text>
      {input.date && <Text style={styles.date}>{pdfText(input.date)}</Text>}
      {input.intro && <Text style={styles.line}>{pdfText(input.intro)}</Text>}
      {input.sections.map((section, i) => <View key={i} style={styles.section} wrap={false}>
        {section.title && <Text style={styles.title}>{pdfText(section.title)}</Text>}
        {section.lines.map((line, j) => <Text key={j} style={styles.line}>{pdfText(line)}</Text>)}
      </View>)}
      <View style={styles.footer}>{input.footer.filter(Boolean).map((line, i) => <Text key={i}>{pdfText(line)}</Text>)}</View>
    </Page>
  </Document>);
  return new Response(new Uint8Array(buffer), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${input.file}"`, "Cache-Control": "private, no-store",
  } });
}
