/**
 * Страницы услуг сайта клиники (servicePages.ts) на English — для страниц с ?lang=en. Тексты те же по смыслу, что ru и ky:
 * общие и осторожные, без обещаний; цены, врачи и сроки — только из данных клиники. Отдельным файлом, чтобы русские и
 * кыргызские тексты не разрастались, а правки других задач в servicePages.ts не конфликтовали с переводом.
 */
export type ServicePageEn = {
  title: string
  intro: string
  when: string[]
  steps: string[]
  faq: [string, string][]
}

export const SERVICE_PAGES_EN: Record<string, ServicePageEn> = {
  konsultaciya: {
    title: 'Dental consultation',
    intro: 'Your first visit: the dentist checks your teeth and gums, takes an X-ray if needed and explains what needs treatment, in what order and how much it will cost.',
    when: ['You haven’t seen a dentist in a while and want to know if everything is fine', 'A tooth hurts, aches or reacts to cold', 'You want a treatment plan and its cost before starting', 'You want a second opinion on treatment already offered'],
    steps: ['You tell the dentist what bothers you — they ask about your health and allergies', 'Teeth and gum check, an X-ray if needed', 'A step-by-step treatment plan with prices — the decision is yours'],
    faq: [['Should I bring anything?', 'Previous X-rays and medical notes, if you have them. If you take medication regularly, tell the dentist.'],
      ['Will treatment start right away?', 'Only if you agree and there is time. Usually you get a plan and a price first, and treatment at the next visit.']],
  },
  gigiena: {
    title: 'Professional teeth cleaning',
    intro: 'A cleaning at the dentist removes tartar and plaque where a toothbrush can’t reach: the main way to prevent cavities and gum inflammation.',
    when: ['Every 6 months — for prevention', 'Bleeding gums or bad breath', 'Visible tartar or dark stains from coffee, tea or smoking', 'Before whitening, implants or braces'],
    steps: ['Ultrasound removes hard tartar', 'Air Flow (powder and water) removes soft plaque and stains', 'Polishing and, if needed, fluoride'],
    faq: [['Does it hurt?', 'Usually not — it can feel sensitive where the gums are inflamed. If your teeth are very sensitive, tell the dentist.'],
      ['How often should I do it?', 'Usually twice a year; more often with braces, implants or gum problems, as the dentist advises.']],
  },
  'lechenie-zubov': {
    title: 'Fillings and root canals',
    intro: 'Treatment of cavities, pulpitis and root canals under local anesthesia: the dentist removes the damaged tissue and restores the tooth with a filling or an inlay.',
    when: ['A dark spot or a hole in a tooth', 'A tooth reacts to cold, hot or sweet', 'A tooth aches or hurts at night — possibly pulpitis', 'An old filling fell out or chipped'],
    steps: ['A check-up and, if needed, an X-ray of the tooth', 'Anesthesia and treatment: a cavity takes one visit, root canals sometimes two or three', 'A filling or an inlay, then a bite check'],
    faq: [['Will it hurt?', 'Treatment is done under local anesthesia — usually you only feel the injection. If you are nervous, tell the dentist: they will choose the right pain relief.'],
      ['Can I eat after a filling?', 'Modern fillings harden under a lamp — you can eat as soon as the numbness wears off.'],
      ['Why is the price “from”?', 'The price depends on how deep the cavity is and how many canals the tooth has. The dentist gives the exact price after the check-up.']],
  },
  hirurgiya: {
    title: 'Tooth extraction and oral surgery',
    intro: 'Tooth extraction, including wisdom teeth, and other oral surgery — under local anesthesia, after an X-ray.',
    when: ['A tooth is too damaged to be treated', 'A wisdom tooth is coming through, hurts or pushes on its neighbours', 'Before implants or braces, as planned by the dentist', 'Inflammation, swelling or an abscess — needs urgent care'],
    steps: ['An X-ray — the dentist checks the roots and the position of the tooth', 'Anesthesia and extraction', 'Advice on what to do and avoid in the first days'],
    faq: [['How long does the socket take to heal?', 'Usually it feels sensitive for the first 2–3 days and heals in 1–2 weeks. The dentist will explain how to care for it.'],
      ['Can a wisdom tooth be removed right away?', 'Often yes, but an X-ray comes first: the position of the tooth affects how complex it is and the price.']],
  },
  protezirovanie: {
    title: 'Crowns and dentures',
    intro: 'Crowns, bridges, inlays and dentures restore badly damaged or missing teeth — so you can chew and smile comfortably again.',
    when: ['A tooth is badly damaged and a filling no longer holds', 'A tooth became fragile after a root canal', 'One or more teeth are missing', 'An old crown or denture broke or rubs'],
    steps: ['A consultation and an X-ray — the dentist suggests options and materials', 'Tooth preparation and an impression or 3D scan, a temporary crown', 'Fitting and fixing the permanent restoration'],
    faq: [['Which crown is best?', 'Porcelain-fused-to-metal is reliable and cheaper; zirconia and ceramic look more natural. The dentist will suggest what suits your tooth.'],
      ['How many visits are needed?', 'Usually 2–3: preparation, fitting and fixing. With a 3D scanner it is sometimes faster.']],
  },
  ortodontiya: {
    title: 'Braces and aligners',
    intro: 'An orthodontist corrects the bite and straightens teeth with braces or clear aligners — for children and adults.',
    when: ['Teeth are crooked or have gaps', 'An uneven bite: teeth don’t meet properly', 'A child aged 6–12 — the best time to see an orthodontist', 'Space is needed for an implant or a crown'],
    steps: ['An orthodontist consultation and X-rays', 'A treatment plan: braces or aligners, timing and price', 'Fitting and adjustment visits every few weeks, a retainer at the end'],
    faq: [['How long does treatment take?', 'Usually one to two years, depending on the bite. The orthodontist gives the exact time after diagnostics.'],
      ['Is it too late for adults?', 'No — teeth can be straightened at any age if the gums are healthy.']],
  },
  implantaciya: {
    title: 'Dental implants',
    intro: 'An implant is a titanium root that holds a crown. It replaces a missing tooth without grinding down the neighbouring teeth, as a bridge would.',
    when: ['One tooth is missing and you don’t want the neighbours ground down for a bridge', 'Several teeth in a row are missing', 'A removable denture doesn’t hold or rubs', 'A tooth was just removed — sometimes the implant is placed right away'],
    steps: ['A consultation and a CT scan — the surgeon checks the bone', 'Placing the implant under local anesthesia', 'Healing (usually 3–6 months), then a healing cap and a crown'],
    faq: [['Does getting an implant hurt?', 'It is placed under local anesthesia. Afterwards there may be swelling and sensitivity for a few days; the dentist will give advice.'],
      ['What makes up the price?', 'The consultation and CT scan, the implant itself, the healing cap or abutment and the crown. If there isn’t enough bone, bone grafting is extra.'],
      ['How long does an implant last?', 'Many years with good hygiene and regular check-ups. Brushing and professional cleanings matter.']],
  },
  estetika: {
    title: 'Whitening and veneers',
    intro: 'Cosmetic dentistry: whitening, veneers and aesthetic restorations — for a brighter, more even smile.',
    when: ['Teeth darkened from coffee, tea or with age', 'Chips, gaps or uneven edges on front teeth', 'You want to change the shape or colour of your teeth', 'Before an important event'],
    steps: ['A consultation: the dentist checks for cavities and chooses the method', 'Professional cleaning before whitening', 'The procedure and advice on keeping the result'],
    faq: [['Is whitening bad for teeth?', 'Professional whitening at the dentist is safe for healthy teeth. There may be temporary sensitivity.'],
      ['Will fillings and crowns whiten too?', 'No — only enamel changes colour. The dentist will tell you if visible fillings should be replaced afterwards.']],
  },
  'detskaya-stomatologiya': {
    title: 'Children’s dentistry',
    intro: 'Treatment and prevention for children’s baby and permanent teeth — calmly and without rushing, so the child isn’t afraid of the dentist.',
    when: ['The first check-up — after the first teeth come in, around age one', 'Spots, holes or darkening on baby teeth', 'The child complains of pain or doesn’t chew on one side', 'Fissure sealing of new molars (ages 6–7 and 11–13)'],
    steps: ['Getting to know each other: the dentist shows the tools and checks the teeth through play', 'A plan: what to treat now and what to watch', 'Treatment or prevention, care tips for parents'],
    faq: [['Do baby teeth need treatment?', 'Yes: a cavity in a baby tooth can harm the permanent tooth growing underneath and cause pain and inflammation.'],
      ['What if my child is scared?', 'The first visit can be just getting to know the dentist, with no treatment. Mention it when booking — the dentist will take their time.']],
  },
  rentgen: {
    title: 'Dental X-rays and CT',
    intro: 'An X-ray shows what a check-up can’t: cavities between teeth, roots, canals and bone. Root canals, extractions and implants are not planned without one.',
    when: ['Before and after a root canal', 'Before a tooth extraction, especially a wisdom tooth', 'Before an implant — a CT scan to check the bone', 'For a full treatment plan — a panoramic X-ray'],
    steps: ['The dentist tells you which X-ray you need: a single tooth, panoramic or CT', 'The X-ray takes a few minutes', 'The dentist goes through the image with you'],
    faq: [['Is it harmful?', 'The dose from modern dental X-rays is very small. If you are pregnant, be sure to tell the dentist.']],
  },
}
