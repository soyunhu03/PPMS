import fs from 'fs';

let content = fs.readFileSync('src/pages/admin.js', 'utf8');

// Fix literal \n strings that should be actual newlines
content = content.replace(/\\n/g, '\n');

// Fix the broken Snyk comments that were inserted mid-code
content = content.replace(/\n      \/\/ deepcode ignore DOMXSS: Input sanitized in showErrorCard via escapeHtml\n'([^']+)'/g, ";\n      showErrorCard('$1');");

// Fix the specific broken line pattern
content = content.replace(
  /try \{ return await getDocs\(colRef\);\s*\n\s*\/\/ deepcode ignore DOMXSS[^\n]*\n[^'']*'([^']+)'[^'']*'([^']+)'[^'']*'([^']+)'\);/,
  "try {\n      return await getDocs(colRef);\n    } catch(e) {\n      showErrorCard('$1','$2','$3');"
);

fs.writeFileSync('src/pages/admin.js', content, 'utf8');
console.log('Fixed admin.js');
