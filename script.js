
"use strict";

// ÉLÉMENTS ET VARIABLES

const $ = id => document.getElementById(id);

const modeleHTML =
    "<!DOCTYPE html>\n" + document.documentElement.outerHTML;

const albumChiffre = JSON.parse(
    $("album-data").textContent
);

const local =
    location.protocol === "file:" ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1";

let photos = [];
let brouillon = [];
let photoActuelle = 0;
let modeApercu = false;
let occupe = false;
let observateur;

// CRÉER UN ÉLÉMENT HTML

function element(tag, classe = "", texte) {
    const el = document.createElement(tag);

    if (classe) el.className = classe;
    if (texte !== undefined) el.textContent = texte;

    return el;
}

// CHIFFREMENT DU LIVRE

function versBase64(octets) {
    const morceaux = [];

    for (let i = 0; i < octets.length; i += 32768) {
        morceaux.push(
            String.fromCharCode(
                ...octets.subarray(i, i + 32768)
            )
        );
    }

    return btoa(morceaux.join(""));
}

function depuisBase64(texte) {
    return Uint8Array.from(
        atob(texte),
        caractere => caractere.charCodeAt(0)
    );
}

async function creerCle(password, sel) {

    if (!window.crypto?.subtle) {
        throw new Error(
            "Utilise Chrome, Edge ou une adresse HTTPS."
        );
    }

    const base = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(password),
        "PBKDF2",
        false,
        ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: sel,
            iterations: 600000,
            hash: "SHA-256"
        },
        base,
        {
            name: "AES-GCM",
            length: 256
        },
        false,
        ["encrypt", "decrypt"]
    );
}

async function chiffrer(contenu, password) {

    const sel = crypto.getRandomValues(
        new Uint8Array(16)
    );

    const iv = crypto.getRandomValues(
        new Uint8Array(12)
    );

    const cle = await creerCle(password, sel);

    const resultat = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        cle,
        new TextEncoder().encode(
            JSON.stringify(contenu)
        )
    );

    return {
        version: 1,
        sel: versBase64(sel),
        iv: versBase64(iv),
        contenu: versBase64(new Uint8Array(resultat))
    };
}

async function dechiffrer(password) {

    if (albumChiffre.version !== 1) {
        throw new Error("Format inconnu");
    }

    const cle = await creerCle(
        password,
        depuisBase64(albumChiffre.sel)
    );

    const resultat = await crypto.subtle.decrypt(
        {
            name: "AES-GCM",
            iv: depuisBase64(albumChiffre.iv)
        },
        cle,
        depuisBase64(albumChiffre.contenu)
    );

    const liste = JSON.parse(
        new TextDecoder().decode(resultat)
    );

    if (!Array.isArray(liste) || liste.some(photo =>
        !Number.isInteger(photo.annee) ||
        photo.annee < 1800 ||
        photo.annee > 2100 ||
        typeof photo.src !== "string" ||
        !/^data:image\/jpeg;base64,/.test(photo.src)
    )) {
        throw new Error("Album invalide");
    }

    return liste;
}

// CONNEXION

if (albumChiffre) {
    $("login-form").hidden = false;
} else {
    $("premiere-visite").hidden = false;
    $("preparer").hidden = !local;
}

$("login-form").addEventListener("submit", async event => {

    event.preventDefault();

    const bouton = event.target.querySelector("button");
    bouton.disabled = true;

    $("login-message").textContent =
        "Ouverture de notre histoire...";

    try {
        const contenu = await dechiffrer(
            $("password").value
        );

        $("password").value = "";
        $("login-message").textContent = "";

        ouvrirSite(contenu);

    } catch (erreur) {
        $("login-message").textContent =
            "Mot de passe incorrect ou album illisible.";

    } finally {
        bouton.disabled = false;
    }
});

// APERÇU AVANT D'AJOUTER LES PHOTOS

$("apercu").addEventListener("click", () => {

    const exemples = [];

    [2005, 2010, 2015, 2020, 2026].forEach(annee => {

        for (let i = 0; i < 6; i++) {
            exemples.push({
                annee: annee,
                src: null
            });
        }
    });

    ouvrirSite(exemples, true);
});

// OUVRIR ET FERMER LE SITE

function ouvrirSite(contenu, apercu = false) {

    photos = contenu;
    modeApercu = apercu;

    $("connexion").hidden = true;
    $("site").hidden = false;
    $("modifier").hidden = !local;

    afficherAlbums();

    window.scrollTo(0, 0);
}

$("deconnexion").addEventListener("click", () => {

    photos = [];
    brouillon = [];
    modeApercu = false;

    observateur?.disconnect();

    [
        "albums",
        "photos-flottantes",
        "navigation-annees",
        "grande-photo"
    ].forEach(id => $(id).replaceChildren());

    $("site").hidden = true;
    $("connexion").hidden = false;

    $("password").value = "";
    $("login-message").textContent = "";

    window.scrollTo(0, 0);
});

// REGROUPER LES PHOTOS PAR ANNÉE

function regrouper(liste) {

    const groupes = new Map();

    liste.forEach(photo => {

        if (!groupes.has(photo.annee)) {
            groupes.set(photo.annee, []);
        }

        groupes.get(photo.annee).push(photo);
    });

    return [...groupes.entries()]
        .sort((a, b) => a[0] - b[0]);
}

// CRÉER UNE PHOTO

function creerImage(photo, index = 0) {

    if (!photo.src) {
        return element(
            "div",
            "placeholder variante-" + index % 3,
            "Votre souvenir ici ♡"
        );
    }

    const image = element("img");

    image.src = photo.src;
    image.alt = "Souvenir de " + photo.annee;
    image.loading = "lazy";
    image.decoding = "async";

    return image;
}

// AFFICHER LES ALBUMS

function afficherAlbums() {

    observateur?.disconnect();

    const albums = $("albums");
    const navigation = $("navigation-annees");

    albums.replaceChildren();
    navigation.replaceChildren();

    const groupes = regrouper(photos);

    $("compteur").textContent = modeApercu
        ? "Mode aperçu — photographies d'exemple"
        : photos.length + " souvenirs • " +
          groupes.length + " années";

    groupes.forEach(([annee, liste]) => {

        // Navigation par année

        const lien = element("a", "", annee);
        lien.href = "#annee-" + annee;

        navigation.appendChild(lien);

        // Nouvelle section

        const section = element("section", "album");
        section.id = "annee-" + annee;

        const entete = element("div", "album-titre");
        const titre = element("div");

        titre.append(
            element(
                "span",
                "sur-titre",
                "Un chapitre de notre histoire"
            ),
            element("h3", "", annee),
            element(
                "span",
                "nombre-photos",
                liste.length + " souvenirs"
            )
        );

        // Carrousel

        const carrousel = element("div", "carrousel");

        liste.forEach((photo, index) => {

            const carte = element("button", "photo");

            carte.append(
                creerImage(photo, index),
                element(
                    "span",
                    "",
                    annee + " — " +
                    String(index + 1).padStart(2, "0")
                )
            );

            carte.onclick = () => {
                ouvrirPhoto(photos.indexOf(photo));
            };

            carrousel.appendChild(carte);
        });

        // Flèches

        const fleches = element("div", "fleches");

        [-1, 1].forEach(direction => {

            const bouton = element(
                "button",
                "fleche",
                direction === -1 ? "‹" : "›"
            );

            bouton.setAttribute(
                "aria-label",
                direction === -1
                    ? "Photos précédentes"
                    : "Photos suivantes"
            );

            bouton.onclick = () => {

                const reduire = matchMedia(
                    "(prefers-reduced-motion: reduce)"
                ).matches;

                carrousel.scrollBy({
                    left: direction *
                          carrousel.clientWidth * .8,
                    behavior: reduire ? "instant" : "smooth"
                });
            };

            fleches.appendChild(bouton);
        });

        entete.append(titre, fleches);
        section.append(entete, carrousel);

        albums.appendChild(section);
    });

    afficherPhotosFlottantes();
    animationsDefilement();

    ["random-nav", "random-hero"].forEach(id => {
        $(id).disabled = photos.length === 0;
    });
}

// PHOTOS FLOTTANTES SUR L'ACCUEIL

function afficherPhotosFlottantes() {

    const zone = $("photos-flottantes");
    zone.replaceChildren();

    const quantite = Math.min(3, photos.length);

    for (let i = 0; i < quantite; i++) {

        const index = Math.floor(
            i * photos.length / quantite
        );

        const photo = photos[index];
        const carte = element("div", "polaroid");

        carte.append(
            creerImage(photo, i),
            element("span", "", photo.annee)
        );

        zone.appendChild(carte);
    }
}

// ANIMATIONS AU DÉFILEMENT

function animationsDefilement() {

    if (!("IntersectionObserver" in window)) return;

    if (matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches) return;

    observateur = new IntersectionObserver(
        entrees => {

            entrees.forEach(entree => {

                if (entree.isIntersecting) {
                    entree.target.classList.remove("attente");
                    observateur.unobserve(entree.target);
                }
            });
        },
        { threshold: .05 }
    );

    document.querySelectorAll(".album").forEach(album => {

        if (album.getBoundingClientRect().top > innerHeight) {
            album.classList.add("attente");
            observateur.observe(album);
        }
    });
}

// VISIONNEUSE PLEIN ÉCRAN

function ouvrirPhoto(index) {

    if (!photos.length) return;

    photoActuelle =
        (index + photos.length) % photos.length;

    const photo = photos[photoActuelle];

    $("grande-photo").replaceChildren(
        creerImage(photo, photoActuelle)
    );

    $("legende-photo").textContent =
        "Un souvenir de " + photo.annee +
        " • " + (photoActuelle + 1) +
        " / " + photos.length;

    if (!$("visionneuse").open) {
        $("visionneuse").showModal();
    }
}

$("fermer-photo").onclick = () => {
    $("visionneuse").close();
};

$("visionneuse").addEventListener("close", () => {
    $("grande-photo").replaceChildren();
});

$("photo-precedente").onclick = () => {
    ouvrirPhoto(photoActuelle - 1);
};

$("photo-suivante").onclick = () => {
    ouvrirPhoto(photoActuelle + 1);
};

$("visionneuse").addEventListener("keydown", event => {

    if (event.key === "ArrowRight") {
        ouvrirPhoto(photoActuelle + 1);
    }

    if (event.key === "ArrowLeft") {
        ouvrirPhoto(photoActuelle - 1);
    }
});

// SOUVENIR ALÉATOIRE

function souvenirAleatoire() {

    if (!photos.length) return;

    let index = Math.floor(
        Math.random() * photos.length
    );

    if (
        photos.length > 1 &&
        $("visionneuse").open &&
        index === photoActuelle
    ) {
        index = (index + 1) % photos.length;
    }

    ouvrirPhoto(index);
}

[
    "random-nav",
    "random-hero",
    "random-photo"
].forEach(id => {
    $(id).onclick = souvenirAleatoire;
});

// OUVRIR L'ATELIER DE PHOTOS

function ouvrirEditeur() {

    if (!local) return;

    brouillon = modeApercu ? [] : photos.slice();

    $("nouveau-password").value = "";
    $("import-message").textContent = "";
    $("save-message").textContent = "";

    actualiserImportations();

    $("editeur").showModal();
}

$("preparer").onclick = ouvrirEditeur;
$("modifier").onclick = ouvrirEditeur;

$("fermer-editeur").onclick = () => {
    if (!occupe) $("editeur").close();
};

$("editeur").addEventListener("cancel", event => {
    if (occupe) event.preventDefault();
});

$("editeur").addEventListener("close", () => {
    brouillon = [];
    $("nouveau-password").value = "";
});

// COMPRESSER LES PHOTOS

async function convertirPhoto(fichier) {

    const url = URL.createObjectURL(fichier);

    try {

        const image = new Image();
        image.src = url;

        await image.decode();

        const ratio = Math.min(
            1,
            1600 / Math.max(
                image.naturalWidth,
                image.naturalHeight
            )
        );

        const canvas = document.createElement("canvas");

        canvas.width = Math.max(
            1,
            Math.round(image.naturalWidth * ratio)
        );

        canvas.height = Math.max(
            1,
            Math.round(image.naturalHeight * ratio)
        );

        const contexte = canvas.getContext("2d");

        contexte.fillStyle = "#ffffff";

        contexte.fillRect(
            0, 0, canvas.width, canvas.height
        );

        contexte.drawImage(
            image,
            0, 0,
            canvas.width,
            canvas.height
        );

        return canvas.toDataURL("image/jpeg", .8);

    } finally {
        URL.revokeObjectURL(url);
    }
}

// BLOQUER LES COMMANDES PENDANT L'IMPORT

function definirOccupation(etat) {

    occupe = etat;

    [
        "fichiers",
        "dossiers",
        "enregistrer",
        "fermer-editeur"
    ].forEach(id => {
        $(id).disabled = etat;
    });

    actualiserImportations();
}

// IMPORTER PLUSIEURS PHOTOS

async function importer(fichiers, parDossier = false) {

    if (occupe || !fichiers.length) return;

    const anneeChoisie = Number($("annee").value);

    if (
        !parDossier &&
        (
            !Number.isInteger(anneeChoisie) ||
            anneeChoisie < 1800 ||
            anneeChoisie > 2100
        )
    ) {
        $("import-message").textContent =
            "Choisis une année valide.";
        return;
    }

    definirOccupation(true);

    let reussies = 0;
    let ignorees = 0;

    try {

        for (let i = 0; i < fichiers.length; i++) {

            const fichier = fichiers[i];

            $("import-message").textContent =
                "Importation : " +
                (i + 1) + " / " + fichiers.length;

            let annee = anneeChoisie;

            // Détecter l'année grâce au nom du dossier

            if (parDossier) {

                const parties = fichier.webkitRelativePath
                    .split("/")
                    .slice(0, -1)
                    .reverse();

                const dossierAnnee = parties.find(
                    nom => /^(18|19|20)\d{2}$|^2100$/.test(nom)
                );

                annee = Number(dossierAnnee);
            }

            if (
                !Number.isInteger(annee) ||
                annee < 1800 ||
                annee > 2100 ||
                !(
                    fichier.type.startsWith("image/") ||
                    /\.(jpg|jpeg|png|webp|gif|bmp|avif|heic|heif)$/i
                    .test(fichier.name)
                )
            ) {
                ignorees++;
                continue;
            }

            try {

                const src = await convertirPhoto(fichier);

                brouillon.push({
                    annee: annee,
                    src: src
                });

                reussies++;

            } catch {
                ignorees++;
            }
        }

    } finally {

        definirOccupation(false);

        $("import-message").textContent =
            reussies + " photo(s) ajoutée(s). " +
            ignorees + " fichier(s) ignoré(s).";
    }
}

$("fichiers").addEventListener("change", event => {

    const fichiers = [...event.target.files];

    event.target.value = "";

    importer(fichiers);
});

$("dossiers").addEventListener("change", event => {

    const fichiers = [...event.target.files];

    event.target.value = "";

    importer(fichiers, true);
});

// LISTE DES ANNÉES IMPORTÉES

function actualiserImportations() {

    const liste = $("liste-importations");
    liste.replaceChildren();

    liste.appendChild(
        element(
            "p",
            "",
            brouillon.length + " photographies dans le livre"
        )
    );

    regrouper(brouillon).forEach(([annee, images]) => {

        const ligne = element("div", "importation");

        const texte = element(
            "span",
            "",
            annee + " — " + images.length + " photos"
        );

        const supprimer = element(
            "button",
            "",
            "Retirer cette année"
        );

        supprimer.disabled = occupe;

        supprimer.onclick = () => {

            if (confirm(
                "Retirer les photos de " + annee + " ?"
            )) {
                brouillon = brouillon.filter(
                    photo => photo.annee !== annee
                );

                actualiserImportations();
            }
        };

        ligne.append(texte, supprimer);
        liste.appendChild(ligne);
    });
}

// ENREGISTRER L'ALBUM CHIFFRÉ

$("enregistrer").addEventListener("click", async () => {

    if (occupe) return;

    const password = $("nouveau-password").value;

    if (!brouillon.length) {
        $("save-message").textContent =
            "Ajoute au moins une photographie.";
        return;
    }

    if (password.length < 12) {
        $("save-message").textContent =
            "Choisis un mot de passe d'au moins 12 caractères.";
        return;
    }

    definirOccupation(true);

    $("save-message").textContent =
        "Chiffrement de vos souvenirs...";

    try {

        const donnees = await chiffrer(
            brouillon,
            password
        );

        // Repartir du HTML original et intégrer
        // uniquement les photos chiffrées.

        const documentFinal = new DOMParser()
            .parseFromString(modeleHTML, "text/html");

        documentFinal
            .getElementById("album-data")
            .textContent = JSON.stringify(donnees);

        const htmlFinal =
            "<!DOCTYPE html>\n" +
            documentFinal.documentElement.outerHTML;

        const fichier = new Blob(
            [htmlFinal],
            { type: "text/html;charset=utf-8" }
        );

        const url = URL.createObjectURL(fichier);

        const lien = document.createElement("a");

        lien.href = url;
        lien.download = "index.html";

        document.body.appendChild(lien);
        lien.click();
        lien.remove();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 60000);

        $("nouveau-password").value = "";

        $("save-message").textContent =
            "Album enregistré ! Remplace ton ancien " +
            "index.html par le fichier téléchargé, " +
            "puis rouvre-le.";

    } catch (erreur) {

        $("save-message").textContent =
            "Impossible d'enregistrer : " + erreur.message;

    } finally {
        definirOccupation(false);
    }
});
