// Copy buttons for the listings
document.querySelectorAll('.code[data-copy]').forEach(function (b) {
  if (!navigator.clipboard) return;
  var k = document.createElement('button'); k.type = 'button'; k.textContent = 'Copy';
  k.addEventListener('click', function () {
    navigator.clipboard.writeText(b.querySelector('pre').textContent).then(function () { k.textContent = 'Copied'; setTimeout(function () { k.textContent = 'Copy'; }, 1500); });
  });
  b.appendChild(k);
});
