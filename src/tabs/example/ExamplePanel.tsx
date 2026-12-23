
/** A tab to copy when making a new one. The text is still there after the island closes. */
export function ExamplePanel() {
  return (
    <div className="example">
      <p>Yeni sekmeler buraya gelecek.</p>
      <textarea aria-label="Deneme yazısı" placeholder="Bir şey yaz" spellCheck={false} />
    </div>
  );
}
