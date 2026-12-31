// Well-known names nobody can take as a new username, so no page can pass for a brand, a platform or a famous
// person. People who already had one keep it, and the owner can still give one from the dashboard (to the real
// person, once they ask). Staff add more under Controls; this list is the start, not the end.
// Usernames are Latin letters, so Arabic names are here as people write them in Latin.
export const RESERVED = [
  // The app, and words that sound like us.
  'tellmetoo_official', 'tellmetoo_team', 'tellmetoo_support', 'tmt', 'tmt_official', 'tellmetoo_eg', 'tellmetooapp',
  // Platforms and apps people would trust a message from.
  'instagram', 'facebook', 'meta', 'whatsapp', 'messenger', 'tiktok', 'snapchat', 'twitter', 'x_official', 'youtube', 'telegram', 'threads',
  'apple', 'microsoft', 'amazon', 'netflix', 'spotify', 'anghami', 'shahid', 'watchit', 'discord', 'reddit', 'linkedin', 'pinterest',
  'ngl', 'sarahah', 'saraha', 'sarhne', 'askfm', 'tellonym', 'gmail', 'googleplay', 'playstore', 'appstore', 'openai', 'chatgpt', 'claude',
  // Banks, wallets and phone companies: the names a scam would use.
  'vodafone', 'vodafone_eg', 'orange', 'orange_eg', 'etisalat', 'etisalat_eg', 'we_eg', 'telecomegypt', 'instapay', 'fawry', 'vodafonecash',
  'cib', 'cib_eg', 'banquemisr', 'nbe', 'ahlybank', 'qnb', 'paypal', 'visa', 'mastercard', 'valu', 'paymob',
  // Government and public bodies.
  'police', 'interior', 'moi_egypt', 'government', 'egypt', 'egypt_gov', 'cabinet', 'presidency', 'unicef', 'un', 'who', 'redcrescent',
  // Big brands well known in Egypt.
  'cocacola', 'pepsi', 'nike', 'adidas', 'puma', 'zara', 'hm', 'mcdonalds', 'kfc', 'starbucks', 'samsung', 'xiaomi', 'oppo', 'huawei',
  'talabat', 'jumia', 'noon', 'carrefour', 'uber', 'careem', 'swvl', 'indrive', 'breadfast', 'elmenus', 'olx', 'dubizzle',
  // Football.
  'alahly', 'al_ahly', 'ahly', 'zamalek', 'pyramidsfc', 'efa', 'fifa', 'uefa', 'caf', 'realmadrid', 'barcelona', 'liverpool', 'manutd', 'mancity', 'chelsea', 'arsenal', 'psg', 'juventus',
  // Famous people, Egyptian and Arab first.
  'mosalah', 'mohamedsalah', 'mo_salah', 'salah', 'trezeguet', 'marmoush', 'omarmarmoush', 'elneny', 'aboutrika', 'mohamedaboutrika',
  'amrdiab', 'amr_diab', 'tamerhosny', 'tamer_hosny', 'mohamedramadan', 'mohamed_ramadan', 'wegz', 'marwanpablo', 'marwanmoussa', 'ahmedsaad', 'mohamedhamaki', 'hamaki',
  'sherine', 'angham', 'elissa', 'nancyajram', 'haifawehbe', 'hendsabry', 'yasminsabri', 'monazaki', 'menashalaby', 'ahmedhelmy', 'karimabdelaziz', 'ahmedezz', 'amirkarara',
  'adelimam', 'mohamedhenedy', 'ahmedmekky', 'mohamedmounir', 'ammarelsherei', 'cairokee', 'assala', 'nawalelzoghby', 'kadimalsahir', 'rashedalmajed', 'mohammedassaf',
  'ronaldo', 'cristiano', 'messi', 'neymar', 'mbappe', 'haaland', 'taylorswift', 'beyonce', 'rihanna', 'drake', 'eminem', 'kimkardashian', 'kyliejenner',
  'elonmusk', 'billgates', 'markzuckerberg', 'mrbeast', 'pewdiepie', 'theweeknd', 'justinbieber', 'arianagrande', 'selenagomez', 'bts', 'blackpink',
];
