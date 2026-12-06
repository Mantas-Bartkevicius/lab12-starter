# LAB12 - Azure Kubernetes Service (AKS), ACR ir Helm

## Darbo failai

- `main.bicep` - AKS Free ir ACR Basic infrastruktura.
- `app.js`, `Dockerfile` - Node.js aplikacija ir jos konteinerio atvaizdas.
- `.github/workflows/build-image.yml` - GitHub Actions kuria v1 arba v2 atvaizda GHCR registre.
- `app.yaml` - Deployment, Service, HPA ir versijoms skaityti skirti RBAC objektai.
- `helm/lab12-web/` - tos pacios aplikacijos Helm Chart; DEV ir PROD konfiguracijos.

## Svarbiausias principas

Atvaizdo zyme (Docker build tag) ir aplikacijos konfiguracijos zyme yra skirtingi dalykai.

| Etapas | Image | Keiciami failai |
|---|---|---|
| Pradinis diegimas | v1 | app.js, app.yaml |
| Rolling update | v1 | app.yaml: APP_TITLE, APP_COLOR |
| Naujas programos kodas | v2 | app.js: IMAGE_MESSAGE; po build/import app.yaml: image, APP_VERSION |
| AKS upgrade | v2 | Azure klasterio versija |
| Helm install | v2 | values.yaml: ACR adresas, owner |
| Helm DEV upgrade | v2 | values-dev.yaml: app.version, app.color; pasirinktinai hpa.minReplicas ir maxReplicas |
| Helm DEV rollback | v2 | Helm release revizija 1 |

Pries pirmaji diegima pakeiskite `PAKEISKITE_ACR` ir `VARDAS_PAVARDE` faile app.yaml. Pries Helm diegima pakeiskite ACR pavadinima ir owner faile values.yaml, atlikite Commit/Push ir Cloud Shell git pull. Helm DEV ir PROD paveldi v2 is values.yaml. V3 image kurti nereikia. DEV upgrade metu galima naudoti `DEV-V2-TEST` (arba darbo aprase nurodyta `DEV-V3`, kuri yra tik konfiguracijos zyme), spalva `#dc2626`, pasirinktinai HPA ribas 2-3. Po rollback griztama i v2 ir pradine DEV konfiguracija (HPA 1-2).

## Svetaines laukai

- Docker image (build tag): Dockerfile ARG/ENV, verte perduodama per GitHub Actions. Tai build metu irasyta zyme, o ne kriptografinis image digest.
- Konfiguracijos zyme: APP_VERSION is app.yaml arba Helm values.
- Control Plane (API Server): Kubernetes API `/version`.
- Node Kubernetes (kubelet): Node status.nodeInfo.kubeletVersion.
- Node/Pod vardai ir IP, namespace, Pod sablono hash: Kubernetes Downward API.

Pod neturi atskiros Kubernetes versijos. API Server ir kubelet informacija atnaujinama kas 15 sekundziu; jei API ar RBAC nepasiekiami, puslapis veikia toliau ir rodo, kad versija nepasiekiama. Mygtukas "Siusti nauja uzklausa" atnaujina rodoma informacija. /healthz, /api/info ir /api/load islieka suderinami su ankstesniu darbu ir tikrintuvu.

## RBAC ir saugumas

App.yaml dabar sudaro 6 YAML objektai, ne 3: ServiceAccount, ClusterRole, ClusterRoleBinding, Deployment, Service, HPA. Helm sukuria analogiskus objektus kiekvienai aplinkai. ClusterRole leidzia tik GET /version ir GET Node objektus (visame klasteryje, ne viename namespace). Diegianciam vartotojui reikia teisiu sukurti siuos RBAC objektus. Nera Secret skaitymo ar Kubernetes resursu keitimo teisiu. Jei Azure prenumeratos politika neleidzia kurti RBAC objektu, kreipkites i destytoja; nesuteikite cluster-admin vien del versiju rodymo.

Tai laikina mokomoji aplikacija: viesas puslapis rodo demonstracine infrastruktura, o /api/load sukuria CPU apkrova. Nenaudokite produkcijoje ir po darbo pasalinkite tik savo LAB12 Resource Group. Pries trinant atlikite tikrinima ir issaugokite ataskaitos rezultatus.
