# Appunti · Kubernetes per chi viene da Docker Compose

> Appunti personali di studio (demo). Fonte di riferimento: la documentazione ufficiale su kubernetes.io.

## I mattoni

- **Pod**: il gruppo più piccolo di container che gira insieme e condivide rete e volumi. Di solito un container per Pod.
- **Deployment**: descrive quanti Pod identici voglio (`replicas`) e come aggiornarli senza fermare il servizio (rolling update).
- **Service**: un nome e un indirizzo stabili davanti a Pod che nascono e muoiono. Tipi da ricordare: `ClusterIP`, `NodePort`, `LoadBalancer`.
- **ConfigMap / Secret**: configurazione e credenziali fuori dall'immagine.
- **Namespace**: separa gli ambienti (per esempio `demo` e `dev`) nello stesso cluster.

## Da Compose a Kubernetes

| Docker Compose | Kubernetes |
| --- | --- |
| `services.api` | Deployment + Service |
| `environment:` | ConfigMap / Secret |
| `volumes:` | PersistentVolumeClaim |
| `depends_on` | readiness probe + riavvii |

## Esercizio pianificato

1. Cluster locale con kind o minikube.
2. Deployment dell'API con due repliche e `readinessProbe` su `/ready`.
3. Service `ClusterIP` e port-forward per provarla.
4. Domanda aperta: PostgreSQL dentro il cluster o fuori? Per un progetto personale, fuori.

## Comandi che uso spesso

```
kubectl get pods -n demo
kubectl describe deployment api -n demo
kubectl logs deploy/api -n demo --tail=50
kubectl rollout undo deployment/api -n demo
```
