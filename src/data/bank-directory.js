export const BANK_COUNTRIES = [
  { code:"NG", name:"Nigeria", currency:"NGN", mode:"provider" },
  { code:"GH", name:"Ghana", currency:"GHS", mode:"provider" },
  { code:"ZA", name:"South Africa", currency:"ZAR", mode:"provider" },
  { code:"KE", name:"Kenya", currency:"KES", mode:"provider" },
  { code:"GB", name:"United Kingdom", currency:"GBP", mode:"preview" },
  { code:"US", name:"United States", currency:"USD", mode:"preview" }
];

export const BANKS = {
  NG: ["Access Bank","Citibank Nigeria","Ecobank Nigeria","Fidelity Bank","FirstBank","FCMB","Globus Bank","GTBank","Jaiz Bank","Keystone Bank","Kuda","Moniepoint MFB","OPay","Optimus Bank","PalmPay","Parallex Bank","Polaris Bank","PremiumTrust Bank","Providus Bank","Stanbic IBTC","Standard Chartered Nigeria","Sterling Bank","SunTrust Bank","TajBank","Union Bank","Unity Bank","Wema Bank","Zenith Bank"],
  US: ["Ally Bank","Bank of America","Capital One","Chase","Citibank","Discover Bank","Fifth Third Bank","Goldman Sachs Bank USA","HSBC USA","Huntington Bank","KeyBank","M&T Bank","Navy Federal Credit Union","PNC Bank","Regions Bank","TD Bank","Truist","U.S. Bank","Wells Fargo"],
  GB: ["Barclays","HSBC UK","Lloyds Bank","NatWest","Nationwide Building Society","Santander UK","Halifax","Monzo","Starling Bank","TSB Bank","The Co-operative Bank","Metro Bank","Virgin Money"],
  GH: ["Access Bank Ghana","Absa Bank Ghana","CalBank","Fidelity Bank Ghana","First National Bank Ghana","GCB Bank","Guaranty Trust Bank Ghana","Republic Bank Ghana","Stanbic Bank Ghana","Standard Chartered Ghana","UBA Ghana","Zenith Bank Ghana"],
  ZA: ["Absa Bank","African Bank","Capitec Bank","Discovery Bank","First National Bank (FNB)","Investec","Nedbank","Standard Bank","TymeBank"],
  KE: ["Absa Bank Kenya","Access Bank Kenya","Co-operative Bank of Kenya","Diamond Trust Bank","Equity Bank","Family Bank","I&M Bank","KCB Bank","NCBA Bank","Stanbic Bank Kenya"]
};

export const BANK_COUNTRY_BY_CODE = Object.fromEntries(BANK_COUNTRIES.map(country => [country.code, country]));
