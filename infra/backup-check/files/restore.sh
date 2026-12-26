set -eu
fail() {
  echo "backup-check failed kind=restore cluster=$SOURCE reason=$1"
  exit 1
}
kubectl get clusters.postgresql.cnpg.io "$SOURCE" -o json > /tmp/source.json || fail source-not-found
# No `backup` section: the copy must never write to the bucket. The Job owns the copy, so it is removed with it.
jq --arg name "$TARGET" --arg source "$SOURCE" --arg job "$JOB_NAME" --arg uid "$JOB_UID" --arg size "$STORAGE" --arg class "$STORAGE_CLASS" '{
  apiVersion: "postgresql.cnpg.io/v1",
  kind: "Cluster",
  metadata: {
    name: $name,
    ownerReferences: [{apiVersion: "batch/v1", kind: "Job", name: $job, uid: $uid}]
  },
  spec: {
    instances: 1,
    imageName: .spec.imageName,
    storage: {size: $size, storageClass: $class},
    resources: .spec.resources,
    bootstrap: {recovery: {source: $source, database: .spec.bootstrap.initdb.database, owner: .spec.bootstrap.initdb.owner}},
    externalClusters: [{
      name: $source,
      barmanObjectStore: (.spec.backup.barmanObjectStore | {destinationPath, endpointURL, s3Credentials, serverName: (.serverName // $source)})
    }]
  }
}' /tmp/source.json > /tmp/target.json || fail manifest
kubectl create -f /tmp/target.json || fail create
if ! kubectl wait --for=condition=Ready "clusters.postgresql.cnpg.io/$TARGET" --timeout="${WAIT_SECONDS}s"; then
  kubectl get clusters.postgresql.cnpg.io "$TARGET" -o jsonpath='{.status.phase}: {.status.phaseReason}{"\n"}' || true
  fail not-ready
fi
