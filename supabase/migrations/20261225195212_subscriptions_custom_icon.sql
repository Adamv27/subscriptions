-- An uploaded icon, shrunk by the browser (js/image.js) and kept in the row so it's private,
-- works offline and goes away with the subscription. Null means `icon` or a letter.
alter table subscriptions.subscriptions
  add column custom_icon text
    check (char_length(custom_icon) <= 100000 and custom_icon ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/]+=*$');
