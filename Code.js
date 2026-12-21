function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Class attendance')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}
