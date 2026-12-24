/**
 * Entry point of the web app. Google calls this function automatically
 * whenever someone opens the web app's URL in a browser.
 *
 * @return {GoogleAppsScript.HTML.HtmlOutput} The page that is shown to the user.
 */
function doGet() {
  // Index.html is a "template" because it contains include() calls that
  // pull in the other HTML files (styles and client-side JavaScript).
  const template = HtmlService.createTemplateFromFile('Index');
  const page = template.evaluate();

  page.setTitle('Class attendance');
  // Makes the page fit phone screens instead of being zoomed out.
  page.addMetaTag('viewport', 'width=device-width, initial-scale=1');

  return page;
}

/**
 * Returns the contents of another HTML file in this project so it can be
 * pasted into a page. Index.html uses this to include Styles.html and
 * Client.html.
 *
 * @param {string} name The file name without the extension, e.g. 'Styles'.
 * @return {string} The raw text of that file.
 */
function include(name) {
  const output = HtmlService.createHtmlOutputFromFile(name);
  return output.getContent();
}
