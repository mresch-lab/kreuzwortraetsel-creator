import morfologik.stemming.*;
import morfologik.fsa.*;
import java.nio.file.*;
import java.nio.*;
import java.io.*;

public class DumpLexicon {
  public static void main(String[] a) throws Exception {
    morfologik.stemming.Dictionary d = morfologik.stemming.Dictionary.read(Paths.get(a[0]));
    DictionaryIterator it = new DictionaryIterator(d, d.metadata.getDecoder(), true);
    PrintStream out = new PrintStream(new BufferedOutputStream(new FileOutputStream(a[1])), false, "UTF-8");
    while (it.hasNext()) { WordData w = it.next(); out.print(w.getWord()); out.print('\t'); out.print(w.getStem()); out.print('\t'); out.println(w.getTag()); }
    out.close();
  }
}
